const { ConnectClient, StartTaskContactCommand } = require("@aws-sdk/client-connect");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const rds = require("rds");
const { extractEmail, safeArrayAccess, safeGet, validateEmailPayload, logEmailProcessing } = require("./helpers/emailSafetyHelpers");
const lambda = new LambdaClient();
const stsClient = new STSClient();
const sqs = new SQSClient();

// ai_generated_code - marks a single Outlook message as read via Graph API PATCH
const markOutlookMessageAsRead = async (accessToken, userName, messageId) => {
    const updateStatusToReadMessage = {
        method: 'PATCH',
        headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
        url: `https://graph.microsoft.com/v1.0/users/${userName}/messages/${messageId}`,
        data: { "isRead": true }
    };
    await axios(updateStatusToReadMessage);
    logEmailProcessing('outlook_message_marked_read', { messageId }, {});
};

// ai_generated_code - bulk-marks all Outlook emails as read before processing to prevent duplicate fetches
const markAllOutlookEmailsAsRead = async (records) => {
    const seen = new Set();
    const outlookEntries = [];

    for (const item of records) {
        try {
            const payload = JSON.parse(item.body);
            if (
                payload.ServiceProvider === 'Outlook' &&
                payload.messageIdOutlook &&
                payload.accessToken &&
                payload.orginalReceiver &&
                !seen.has(payload.messageIdOutlook)
            ) {
                seen.add(payload.messageIdOutlook);
                outlookEntries.push({
                    accessToken: payload.accessToken,
                    userName: payload.orginalReceiver,
                    messageId: payload.messageIdOutlook
                });
            }
        } catch (err) {
            logEmailProcessing('mark_read_parse_error', { sqsMessageId: item.messageId }, {
                errorMessage: err.message
            });
        }
    }

    if (outlookEntries.length === 0) return;

    logEmailProcessing('bulk_mark_read_start', {Ids: outlookEntries.map(entry => entry.messageId)}, { count: outlookEntries.length });

    for (const entry of outlookEntries) {
        try {
            await markOutlookMessageAsRead(entry.accessToken, entry.userName, entry.messageId);
        } catch (err) {
            logEmailProcessing('bulk_mark_read_error', { messageId: entry.messageId }, {
                errorMessage: err.message
            });
        }
    }

    logEmailProcessing('bulk_mark_read_complete', {}, { count: outlookEntries.length });
};

const newThread = async (con, fromEmail, toEmail, subject, timezone, parentThreadId) => {
    logEmailProcessing('thread_creation_start', { fromEmail, toEmail, subject }, { parentThreadId, timezone });
    const sql = `INSERT INTO Email_Thread (FromEmail,ToEmail,subject,InitiationMethod,DateTime,ParentThreadId) VALUES (?,?,?,?,?,?)`;
    let timeNow = await rds.formatTimezone(timezone, new Date());
    const field = [extractEmail(fromEmail), extractEmail(toEmail), subject, 'INBOUND', timeNow, parentThreadId];
    const result = await rds.getRecordFromRDS(con, sql, field);
    logEmailProcessing('thread_created', { fromEmail, toEmail, subject }, { threadId: result.insertId, parentThreadId });
    return result;
}
/**
 * Determines thread status (new or existing)
 */
const determineThreadStatus = (active, activityResult) => {
    return active.length === 0 || activityResult.length === 0;
};

/**
 * Checks if old thread activity is complete
 */
const isOldThreadComplete = (isNewThread, activityResult) => {
    return !isNewThread && (activityResult.length >= 2 ? activityResult[1].Status === 'complete' : true);
};

/**
 * Builds task attributes for Connect
 */
const buildTaskAttributes = (taskObj, timeNow) => {
    const { payload, threadId, active, fromEmail, toEmail, activityId, messageId } = taskObj;
    const toName = toEmail.split('<').length > 1 ? toEmail.split('<')[0].trim().replaceAll('"', '') : toEmail;
    const subjectArray = safeGet(payload, 'info.subject', []);
    const subjectText = safeArrayAccess(subjectArray, 0, '(no subject)');
    
    return {
        channel: "EMAIL",
        threadId: `${threadId}`,
        isNewThread: active.length === 0 ? "true" : "false",
        customerId: payload.dbName,
        from: fromEmail,
        to: toName,
        InitiationMethod: "INBOUND",
        routed: 'Routed',
        toAddresses: fromEmail,
        attachmentsList: JSON.stringify(payload.attachments),
        subject: subjectText,
        body: 'New Message',
        messageId,
        activityId: `${activityId}`,
        datetime: `${timeNow}`,
        cc: JSON.stringify(payload.info.cc)
    };
};

/**
 * Creates Connect task
 */
const createConnectTask = async (taskObj, attributes, con) => {
    const { threadId, resultInstanceId, connect, payload } = taskObj;
    const instanceRecord = safeArrayAccess(resultInstanceId, 0, '');
    
    if (!instanceRecord?.AWSConnectNo) {
        console.error('[createConnectTask] Missing AWSConnectNo in resultInstanceId');
        await rds.endConnection(con);
        return;
    }
    
    const params = {
        InstanceId: `${instanceRecord.AWSConnectNo}`,
        Name: attributes.subject,
        Attributes: attributes,
        ContactFlowId: `${payload.EmailContactFlowId}`,
        Description: 'Email Task'
    };
    
    logEmailProcessing('task_creation_request', { threadId }, { instanceId: params.InstanceId, taskName: params.Name });
    
    try {
        const command = new StartTaskContactCommand(params);
        const dataconn = await connect.send(command);
        logEmailProcessing('task_created_success', { threadId }, { contactId: dataconn.ContactId });
        await rds.endConnection(con);
    } catch (err) {
        logEmailProcessing('task_creation_error', { threadId }, { 
            errorMessage: err.message, 
            errorStack: err.stack,
            errorName: err.name 
        });
    }
};

/**
 * Updates activity with agent info
 */
const updateActivityWithAgent = async (con, threadId, agentId, contactId) => {
    const sql = 'UPDATE Email_Activity SET Status=?, ContactId=?, AgentName=? WHERE ThreadId=? AND ContactId is null';
    const field = ["InProgress", contactId, agentId, threadId];
    await rds.getRecordFromRDS(con, sql, field);
};

/**
 * Sends notification via Lambda
 */
const sendNotification = async (threadId, payload, agentID) => {
    const lambdaPayload = {
        userid: payload.dbName,
        agentId: agentID,
        threadId: threadId
    };
    
    logEmailProcessing('notification_lambda_invoke', { threadId }, { 
        agentId: agentID, 
        customerId: payload.dbName 
    });
    
    const invokeParams = {
        FunctionName: process.env.NotificationEmailV2,
        InvocationType: "Event",
        Payload: Buffer.from(JSON.stringify(lambdaPayload))
    };
    
    const command = new InvokeCommand(invokeParams);
    const invkdone = await lambda.send(command);
    logEmailProcessing('notification_lambda_invoked', { threadId }, { statusCode: invkdone.StatusCode });
};

/**
 * Handles notification flow for existing threads
 */
const handleNotificationFlow = async (con, taskObj, activityResult) => {
    const { threadId, payload } = taskObj;
    const filteredActivities = activityResult.filter(item => item.AgentName !== null);
    
    logEmailProcessing('notification_flow_start', { threadId }, { activityCount: filteredActivities.length });
    
    const firstActivity = safeArrayAccess(filteredActivities, 0, '');
    const agentId = firstActivity ? firstActivity.AgentName : null;
    const contactId = firstActivity ? firstActivity.ContactId : null;
    
    await updateActivityWithAgent(con, threadId, agentId, contactId);
    const agentID = await getAgentIdByName(con, agentId);
    await rds.endConnection(con);
    await sendNotification(threadId, payload, agentID);
};

/**
 * Task And Notification Logic
 */
const TaskOrNotification = async (timezone, taskObj) => {
    const { payload, threadId, active, notAcceptedScenerioParam } = taskObj;
    const timeNow = await rds.formatTimezone(timezone, new Date());
    const con = await rds.createConnectionwithDB(payload.dbName, false);
    
    const activitySqll = `SELECT * from Email_Activity where ThreadId =?  AND ( InitiationMethod = ? or InitiationMethod = ? ) order by ActivityId desc`;
    let activityResult = await rds.getRecordFromRDS(con, activitySqll, [threadId, 'INBOUND', 'TRANSFER']);
    
    logEmailProcessing('activity_query_result', { threadId }, { 
        activityCount: activityResult.length, 
        activeCount: active.length 
    });
    
    const isNewThread = determineThreadStatus(active, activityResult);
    const isOldComplete = isOldThreadComplete(isNewThread, activityResult);
    
    logEmailProcessing('thread_status_check', { threadId }, { 
        isNewThread, 
        isOldComplete 
    });
    
    const shouldCreateTask = isNewThread || isOldComplete || notAcceptedScenerioParam === 'complete';
    
    if (shouldCreateTask) {
        const attributes = buildTaskAttributes(taskObj, timeNow);
        logEmailProcessing('task_creation_attributes', { 
            fromEmail: attributes.from, 
            threadId: attributes.threadId,
            customerId: attributes.customerId 
        }, { 
            isNewThread: attributes.isNewThread,
            subject: attributes.subject 
        });
        await createConnectTask(taskObj, attributes, con);
    } else {
        await handleNotificationFlow(con, taskObj, activityResult);
    }
};

let autoResponse = async (con, subject, toEmail, replyFrom, threadId, dbName, messageId) => {
    const checkAutoResponse = 'SELECT * FROM Email_Config';
    const resultUtoResponse = await rds.getRecordFromRDS(con, checkAutoResponse, []);
    const configRecord = safeArrayAccess(resultUtoResponse, 0, '');
    if (!configRecord?.EmailAutoResponseText) {
        logEmailProcessing('auto_response_config_missing', { threadId, customerId: dbName }, { 
            reason: 'Missing EmailAutoResponseText in config' 
        });
        return "DONE";
    }
    // if email auto response enabled for customer
    const strippedInput = configRecord.EmailAutoResponseText.replace(/<[^>]*>/g, "");
    const isOnlySpaces = strippedInput.trim() === "";
    if (configRecord.EnableEmailAutoResponse && !isOnlySpaces) {
        const subjectt = subject;
        const from = extractEmail(toEmail);
        const to = [extractEmail(replyFrom)];
        const obj = {
            from,
            toAddresses: to,
            ccAddresses: [],
            bccAddresses: [],
            attachmentKeys: [],
            subject: subjectt,
            bodyText: configRecord.EmailAutoResponseText,
            type: 'agent',
            threadId,
            customerId: dbName,
            isComplete: false,
            messageId: messageId,
            userId: dbName,
            agentId: `${Date.now()}`,
            autoResponse: true
        }
        logEmailProcessing('auto_response_sending', { 
            fromEmail: obj.from, 
            toEmail: obj.toAddresses[0],
            threadId,
            customerId: dbName 
        }, { subject: subjectt });
        let params = {
            MessageGroupId: `${obj.from.includes('<') ? obj.from.split('<')[1].split('>')[0] : obj.from}`,
            MessageDeduplicationId: `${Date.now()}${Math.random()}`,
            MessageBody: JSON.stringify(obj),
            QueueUrl: process.env.outboundSqsEmailV2
        };
        const command = new SendMessageCommand(params);
        let sendToSqs = await sqs.send(command);
        return sendToSqs;
    }
    else {
        return "DONE";
    }
}
const RemoveFwdReplyFromSuject = (subject) => {
    if (!subject || typeof subject !== 'string') {
        return '(no subject)';
    }
    
    let finalSubject = subject;
    
    if (finalSubject.includes('RE:')) {
        finalSubject = finalSubject.split("RE: ")[1] || finalSubject;
        if (finalSubject.includes('Re:')) {
            finalSubject = finalSubject.split("Re: ")[1] || finalSubject;
        }
    } else if (finalSubject.includes('Re:')) {
        finalSubject = finalSubject.split("Re: ")[1] || finalSubject;
        if (finalSubject.includes('RE:')) {
            finalSubject = finalSubject.split("RE: ")[1] || finalSubject;
        }
    }
    
    if (finalSubject.includes('Fwd:')) {
        finalSubject = finalSubject.split("Fwd: ")[1] || finalSubject;
    }
    
    return finalSubject.trim() || '(no subject)';
}
const parseAttachments = (payload) => {
    let attachmentsArray = [];
    let inlineImagesArray = [];

    try {
        if (typeof payload.attachments === 'string') {
            attachmentsArray = JSON.parse(payload.attachments);
        } else if (Array.isArray(payload.attachments)) {
            attachmentsArray = payload.attachments;
        }
    } catch (e) {
        console.error('Error parsing attachments:', e);
    }

    try {
        if (typeof payload.inlineImages === 'string') {
            inlineImagesArray = JSON.parse(payload.inlineImages);
        } else if (Array.isArray(payload.inlineImages)) {
            inlineImagesArray = payload.inlineImages;
        }
    } catch (e) {
        console.error('Error parsing inlineImages:', e);
    }

    return { attachmentsArray, inlineImagesArray };
};

let DumpIntoEmailActivity = async (con, timezone, emailActivityObj) => {
    const {payload, threadId, messageId, messageIdToSaveOutlook, conversationId } = emailActivityObj;
    payload.info.bodyText = undefined;
    console.log({ payy: payload.info })

    const { attachmentsArray, inlineImagesArray } = parseAttachments(payload);
    payload.attachments = JSON.stringify(attachmentsArray);
    payload.inlineImages = JSON.stringify(inlineImagesArray);
    const attachmentLength = attachmentsArray.length;

    console.log({ cc: payload.info.cc })
    console.log({ to: payload.info.to })

    if (payload?.info?.to?.length) {
        payload.info.to = payload.info.to.map(to => {
            if (to.includes('<')) {
                to = to.split('<')[1].split('>')[0]
            }
            return to;
        })

    }

    if (payload?.info?.cc?.length) {
        if (Array.isArray(payload.info.cc)) {
            let checks = payload.info.cc.find(item => item.includes('<') || item.includes('>'))
            if (!checks) {
                payload.info.cc = payload.info.cc.map(cc => {
                    if (cc.includes('<')) {
                        cc = cc.split('<')[1].split('>')[0]
                    }
                    return cc;
                })

            }
            else {
                const emailRegex = /<([^>,]+@[^>,]+)>/g;
                const matches = payload.info.cc[0].match(emailRegex);
                payload.info.cc = matches.map((match) => match.slice(1, -1));
            }
        }




    }
    if (payload?.info?.bcc?.length) {
        payload.info.bcc = payload.info.bcc[0].split(',')
        payload.info.bcc = payload.info.bcc.map(bcc => {
            if (bcc.includes('<')) {
                bcc = bcc.split('<')[1].split('>')[0]
            }
            return bcc;
        })
    }
    console.log({ cc: payload.info.cc })
    console.log({ to: payload.info.to })
    console.log({ attributes: payload.attachments });
    let timeNow = await rds.formatTimezone(timezone, new Date());
    payload.info.conversationId = conversationId ?? undefined;
    let check = payload.info.to.filter(item => item.toLowerCase() === payload.orginalReceiver.toLowerCase());
    console.log({ checkScenerio: check })
    if (check.length) {
        payload.info.to = payload.info.to.filter(item => item.toLowerCase() !== payload.orginalReceiver.toLowerCase());
        payload.info.to = [payload.orginalReceiver, ...payload.info.to]
    }
    const activitySql = `INSERT INTO Email_Activity (ThreadId,ActivityTime,Type,TEXT,MessageText,MessageId,HaveAttachments,Channel,InitiationMethod,AttachmentsUrl,Status,InlineAttachmentKeys,Attributes,OutlookMessageID) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const activityField = [threadId, timeNow, 'customer', payload.body, payload.messageText, messageId, attachmentLength, 'Email', 'INBOUND', payload.attachments, 'Routed', payload.inlineImages, JSON.stringify(payload.info), messageIdToSaveOutlook];
    const activityResult = await rds.getRecordFromRDS(con, activitySql, activityField);
    return activityResult;
}
let insertIntoExistingThread = async (con, timezone, threadObj) => {
    let {active, payload, messageId, messageIdToSaveOutlook, conversationId } = threadObj;
    
    // ✅ DEFENSIVE CHECK: Ensure we have thread records, not activity records
    if (active.length > 0) {
        const firstItem = active[0];
        
        // Check if we received activities instead of threads
        if (firstItem.ActivityId && !firstItem.FromEmail) {
            logEmailProcessing('thread_data_type_error', { 
                customerId: payload.dbName 
            }, { 
                reason: 'Received activities instead of threads in insertIntoExistingThread',
                activityId: firstItem.ActivityId,
                threadId: firstItem.ThreadId,
                activeLength: active.length
            });
            
            // Fetch the correct thread record
            const threadId = Number(firstItem.ThreadId);
            if (threadId) {
                const correctThread = await rds.getRecordFromRDS(
                    con,
                    `SELECT * FROM Email_Thread WHERE IsActive=? AND ThreadId=?`,
                    [1, threadId]
                );
                
                if (correctThread.length > 0) {
                    active = correctThread;
                    logEmailProcessing('thread_data_corrected', { 
                        threadId,
                        customerId: payload.dbName 
                    }, { 
                        correctedThreadCount: correctThread.length 
                    });
                } else {
                    logEmailProcessing('thread_correction_failed', { 
                        threadId,
                        customerId: payload.dbName 
                    }, { 
                        reason: 'Thread is no longer active or does not exist' 
                    });
                }
            }
        }
    }
    
    const firstActive = safeArrayAccess(active, 0, '');
    const lastActive = safeArrayAccess(active, active.length - 1, '');
    const threadId = firstActive ? firstActive.ThreadId : null;
    const notAcceptedScenerio = lastActive ? lastActive.Status : null;
    logEmailProcessing('existing_thread_insert', { 
        threadId,
        customerId: payload.dbName 
    }, { 
        activeCount: active.length,
        lastStatus: notAcceptedScenerio,
        conversationId,
        dataType: firstActive?.ActivityId ? 'activity' : 'thread'
    });

    // here will be dump into Email-Activity Table
    const emailActivityObj1 = {payload, threadId, messageId, messageIdToSaveOutlook, conversationId };
    const activityResult = await DumpIntoEmailActivity(con, timezone, emailActivityObj1);
    const activityId = activityResult.insertId;
    logEmailProcessing('email_activity_inserted', { threadId, customerId: payload.dbName }, { activityId });
    return { threadId, activityId, notAcceptedScenerio };
}
let insertNewThread = async (con, timezone, newThreadObj) => {
    const {fromEmail, toEmail, subject, payload, replyFrom, messageId, messageIdToSaveOutlook, conversationId, parentThreadId} = newThreadObj;
    logEmailProcessing('new_thread_insert_start', { 
        fromEmail, 
        toEmail, 
        subject,
        customerId: payload.dbName 
    }, { 
        parentThreadId,
        conversationId 
    });
    // here will be create new record into the Tread Table the get the thread id
    let result = await newThread(con, fromEmail, toEmail, subject, timezone, parentThreadId)
    const threadId = result.insertId


    // here will be dump into Email-Activity Table
    const emailActivityObj2 = {payload, threadId, messageId, messageIdToSaveOutlook, conversationId };
    const activityResult = await DumpIntoEmailActivity(con, timezone, emailActivityObj2);

    const activityId = activityResult.insertId;
    logEmailProcessing('new_thread_activity_inserted', { threadId, customerId: payload.dbName }, { activityId });

    await autoResponse(con, `Re: ${subject}`,
        toEmail,
        replyFrom,
        threadId,
        payload.dbName,
        payload.messageId)
    return { threadId, activityId };
}

/**
 * Validates payload and logs results
 */
const validateAndLogPayload = (payload, messageId) => {
    const validation = validateEmailPayload(payload);
    
    if (!validation.isValid) {
        logEmailProcessing('invalid_payload', {
            customerId: payload?.dbName,
            messageId
        }, {
            errors: validation.errors,
            payload: JSON.stringify(payload).substring(0, 500)
        });
        console.error('[processEmailV2] Invalid payload, skipping record:', {
            messageId,
            errors: validation.errors
        });
        return false;
    }
    
    if (validation.warnings.length > 0) {
        logEmailProcessing('payload_warnings', {
            customerId: payload?.dbName,
            messageId
        }, {
            warnings: validation.warnings
        });
        console.warn('[processEmailV2] Payload warnings:', {
            messageId,
            warnings: validation.warnings
        });
    }
    
    return true;
};

/**
 * Initializes AWS resources (Connect client, DB connection, timezone)
 */
const initializeResources = async (payload) => {
    const resultInstanceId = await getInstanceConfig(payload.dbName);
    let Regionn, Rolee;
    if (resultInstanceId?.length) {
        Regionn = resultInstanceId[0].Region;
        Rolee = resultInstanceId[0].CrossAccountRole;
    }
    const connect = await getConnectClient(Rolee, Regionn);
    const con = await rds.createConnectionwithDB(payload.dbName, false);
    const timezone = await rds.getTimezone(con);
    
    return { resultInstanceId, connect, con, timezone };
};

/**
 * Fetches Outlook thread data
 */
const fetchOutlookThreadData = async (payload, toEmail) => {
    logEmailProcessing('outlook_thread_fetch_start', { 
        toEmail,
        customerId: payload.dbName 
    }, { 
        conversationId: payload.conversationId 
    });

    const fetchOutlookThread = await axios({
        method: 'GET',
        headers: { 'Authorization': `Bearer ${payload.accessToken}` },
        url: `https://graph.microsoft.com/v1.0/users/${toEmail}/messages?filter=conversationId eq '${payload.conversationId}'&select=body`
    });

    const threadValues = safeGet(fetchOutlookThread, 'data.value', []);
    logEmailProcessing('outlook_thread_fetched', { 
        toEmail,
        customerId: payload.dbName 
    }, { 
        thread: threadValues 
    });

    return threadValues;
};

/**
 * Processes Outlook thread extraction and lookup
 */
const processOutlookThread = async (con, payload, threadValues) => {
    const extractedThreadId = extractThreadIdFromOutlook(threadValues);
    logEmailProcessing('outlook_thread_id_extraction', { 
        customerId: payload.dbName 
    }, { 
        extractedThreadId,
        found: !!extractedThreadId 
    });

    if (!extractedThreadId) {
        const active = await findActiveThreadByConversationId(con, payload.conversationId);
        return { active, parentThreadId: null, allActivities: [] };
    }

    const threadIdNum = Number(extractedThreadId);
    const allActivities = await rds.getRecordFromRDS(
        con, 
        `SELECT * FROM Email_Activity WHERE ThreadId=?`, 
        [threadIdNum]
    );
    logEmailProcessing('double_config_check', { 
        threadId: threadIdNum,
        customerId: payload.dbName 
    }, { 
        activities: allActivities 
    });

    const active = await rds.getRecordFromRDS(
        con, 
        `SELECT * FROM Email_Thread WHERE IsActive=? AND ThreadId=?`, 
        [1, threadIdNum]
    );
    logEmailProcessing('thread_lookup_by_id', { 
        threadId: threadIdNum,
        customerId: payload.dbName 
    }, { 
        activities: active,
        length: active.length
    });

    let parentThreadId = null;
    if (!active.length) {
        parentThreadId = await findParentThreadId(con, extractedThreadId, payload.conversationId);
    }

    return { active, parentThreadId, allActivities };
};

/**
 * Finds active thread based on service provider
 */
const findActiveThread = async (con, payload, fromEmail, toEmail, subject) => {
    if (payload.ServiceProvider === 'Outlook') {
        const threadValues = await fetchOutlookThreadData(payload, toEmail);
        return await processOutlookThread(con, payload, threadValues);
    }
    
    const active = await rds.getRecordFromRDS(
        con, 
        `SELECT * FROM Email_Thread WHERE IsActive=? AND FromEmail=? AND ToEmail=? AND subject=? ORDER BY ThreadId ASC`, 
        [1, fromEmail, toEmail, subject.trim()]
    );
    console.log({ active });
    return { active, parentThreadId: null, allActivities: [] };
};

/**
 * Creates or updates thread and activity
 */
const processThreadAndActivity = async (con, timezone, active, threadData, routingDecision) => {
    const { payload, fromEmail, toEmail, subject, replyFrom, parentThreadId, messageIdToSave, messageIdToSaveOutlook } = threadData;
    
    const threadObj = {
        active, 
        payload, 
        messageId: messageIdToSave, 
        messageIdToSaveOutlook, 
        conversationId: payload.conversationId 
    };

    if (active.length === 0) {
        logEmailProcessing('processing_path_selected', { 
            fromEmail,
            toEmail,
            subject,
            customerId: payload.dbName 
        }, { 
            path: 'new_thread_creation' 
        });
        const newThreadObj = {
            ...threadObj,
            fromEmail, 
            toEmail, 
            subject, 
            replyFrom, 
            parentThreadId
        };
        return await insertNewThread(con, timezone, newThreadObj);
    }
    
    logEmailProcessing('processing_path_selected', { 
        customerId: payload.dbName 
    }, { 
        path: routingDecision.path 
    });
    return await insertIntoExistingThread(con, timezone, threadObj);
};

/**
 * Processes single email record
 */
const processEmailRecord = async (item, event) => {
    const payload = JSON.parse(item.body);
    logEmailProcessing('record_processing_start', { 
        customerId: payload?.dbName,
        messageId: item.messageId,
        payload: JSON.stringify(payload) 
    }, { 
        serviceProvider: payload?.ServiceProvider 
    });

    if (!validateAndLogPayload(payload, item.messageId)) {
        return;
    }

    const { resultInstanceId, connect, con, timezone } = await initializeResources(payload);
    
    const emailMetadata = extractEmailMetadata(payload);
    if (!emailMetadata) {
        console.error('[handler] Missing fromEmail, skipping record:', { payload: payload });
        await rds.endConnection(con);
        return;
    }
    const { fromEmail, subject, toEmail } = emailMetadata;

    const { active: initialActive, parentThreadId: initialParentThreadId, allActivities } = 
        await findActiveThread(con, payload, fromEmail, toEmail, subject);

    const routingDecision = await determineEmailThreadRouting(
        con,
        payload,
        initialActive,
        allActivities,
        toEmail,
        fromEmail,
        subject
    );

    const active = routingDecision.finalActive;
    const parentThreadId = routingDecision?.parentThreadId || initialParentThreadId;

    logEmailProcessing('parent_thread_determined', { 
        customerId: payload.dbName 
    }, { 
        parentThreadId,
        hasParent: !!parentThreadId 
    });

    const replyFrom = safeArrayAccess(safeGet(payload, 'info.from', []), 0, '');
    const messageIdToSave = event.Records[0].messageId;
    const messageIdToSaveOutlook = payload.messageIdOutlook;

    logEmailProcessing('thread_routing_decision', { 
        customerId: payload.dbName 
    }, { 
        activeThreadCount: active?.length || 0,
        messageId: messageIdToSave,
        routingPath: routingDecision.path 
    });

    const threadData = {
        payload, fromEmail, toEmail, subject, replyFrom, 
        parentThreadId, messageIdToSave, messageIdToSaveOutlook
    };
    
    const result = await processThreadAndActivity(con, timezone, active, threadData, routingDecision);
    await rds.endConnection(con);

    const taskObj = {
        payload,
        threadId: result.threadId,
        active,
        fromEmail,
        toEmail,
        activityId: result.activityId,
        resultInstanceId,
        connect,
        messageId: event.Records[0].messageId,
        notAcceptedScenerioParam: result.notAcceptedScenerio || ''
    };
    await TaskOrNotification(timezone, taskObj);
};

exports.handler = async (event, context) => {
    try {
        logEmailProcessing('lambda_invocation_start', {}, { 
            recordCount: event.Records?.length,
            records: event.Records
        });
        
        const records = event.Records;

        // ai_generated_code - mark all Outlook emails as read upfront to prevent duplicate fetch
        await markAllOutlookEmailsAsRead(records);

        for (const item of records) {
            await processEmailRecord(item, event);
        }
        
        logEmailProcessing('lambda_invocation_complete', {}, { 
            recordsProcessed: records.length 
        });
    } catch (err) {
        logEmailProcessing('lambda_invocation_error', {}, { 
            errorMessage: err.message,
            errorStack: err.stack,
            errorName: err.name 
        });
    }
};

const getAgentIdByName = async (conDB, agentName) => {
    const queryToGetData = `SELECT UserId FROM Users WHERE UserName  = ?`;
    const result = await rds.getRecordFromRDS(conDB, queryToGetData, agentName);
    const userRecord = safeArrayAccess(result, 0, '');
    if (!userRecord?.UserId) {
        logEmailProcessing('agent_id_lookup_failed', {}, { 
            agentName,
            reason: 'UserId not found' 
        });
        return null;
    }
    logEmailProcessing('agent_id_lookup_success', {}, { agentName, userId: userRecord.UserId });
    return userRecord.UserId;
};

const getInstanceConfig = async (DBName) => {
    let resultInstanceId;
    try {
        const conOmni = await rds.createConnectionwithDB('omningage', false);
        const sqlInstanceId = 'SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID FROM OmniCustomerDetails where OmniCustomerID=?';
        resultInstanceId = await rds.getRecordFromRDS(conOmni, sqlInstanceId, [`${DBName}futz`]);
        await rds.endConnection(conOmni);
        logEmailProcessing('instance_config_retrieved', { 
            customerId: DBName 
        }, { 
            hasConfig: resultInstanceId.length > 0,
            region: resultInstanceId[0]?.Region 
        });
    } catch (error) {
        logEmailProcessing('instance_config_error', {
            customerId: DBName
        }, {
            errorMessage: error.message,
            errorStack: error.stack
        });
        throw error;
    }
    return resultInstanceId;
};

const getConnectClient = async (Rolee, Regionn) => {
    try {
        if (Rolee) {
            const stsParams = {
                RoleArn: Rolee,
                DurationSeconds: 3600,
                RoleSessionName: "cross-account-lambda-session"
            };
            const stsCommand = new AssumeRoleCommand(stsParams);
            const stsResults = await stsClient.send(stsCommand);
            return new ConnectClient({
                region: Regionn,
                credentials: {
                    accessKeyId: stsResults.Credentials.AccessKeyId,
                    secretAccessKey: stsResults.Credentials.SecretAccessKey,
                    sessionToken: stsResults.Credentials.SessionToken
                }
            });
        }
        return new ConnectClient();
    } catch (error) {
        console.error('[getConnectClient] Error:', { error: error.message, stack: error.stack, Rolee, Regionn });
        throw error;
    }
};

const extractEmailMetadata = (payload) => {
    try {
        const fromEmailRaw = safeArrayAccess(safeGet(payload, 'info.from', []), 0, '');
        const fromEmail = extractEmail(fromEmailRaw);
        if (!fromEmail) {
            return null;
        }
        const subjectRaw = safeArrayAccess(safeGet(payload, 'info.subject', []), 0, '(no subject)');
        const subject = RemoveFwdReplyFromSuject(subjectRaw);
        const toEmail = payload.orginalReceiver;
        logEmailProcessing('email_metadata_extracted', { 
            fromEmail, 
            toEmail, 
            subject,
            customerId: payload.dbName 
        }, { 
            serviceProvider: payload.ServiceProvider 
        });
        return { fromEmail, subject, toEmail };
    } catch (error) {
        console.error('[extractEmailMetadata] Error:', { error: error.message, stack: error.stack, payload });
        throw error;
    }
};

const extractThreadIdFromOutlook = (threadValues) => {
    try {
        if (!Array.isArray(threadValues)) return null;
        
        const pattern = /omnithread-(\d+)-end/;
        let threadId = null;
        
        const reversedValues = [...threadValues].reverse();
        reversedValues.some(item => {
            const bodyContent = safeGet(item, 'body.content', '');
            if (bodyContent.includes('omnithread')) {
                const match = bodyContent.match(pattern);
                if (match) {
                    threadId = match[1];
                    return true;
                }
            }
            return false;
        });
        
        return threadId;
    } catch (error) {
        console.error('[extractThreadIdFromOutlook] Error:', { error: error.message, stack: error.stack, threadValuesLength: threadValues?.length });
        return null;
    }
};

const findParentThreadId = async (con, threadId, conversationId) => {
    try {
        const onBehalfCheck = await rds.getRecordFromRDS(
            con, 
            `SELECT * FROM Email_Activity WHERE TEXT LIKE '%omniOnBehalfThread-${threadId}%' ORDER BY ThreadId DESC`, 
            []
        );
        console.log('onBehalfCheck:', onBehalfCheck);
        
        if (onBehalfCheck.length) {
            return onBehalfCheck[0]['ThreadId'];
        }
        
        const conversationCheck = await rds.getRecordFromRDS(
            con, 
            `SELECT * FROM Email_Activity WHERE Attributes LIKE '%${conversationId}%' ORDER BY ThreadId DESC`, 
            []
        );
        console.log('conversationCheck:', conversationCheck);
        
        const parentId = conversationCheck.length ? Number(conversationCheck[0]['ThreadId']) : null;
        if (parentId) {
            console.log('Parent Thread Id:', parentId);
        }
        return parentId;
    } catch (error) {
        console.error('[findParentThreadId] Error:', { error: error.message, stack: error.stack, threadId, conversationId });
        throw error;
    }
};

const findActiveThreadByConversationId = async (con, conversationId) => {
    try {
        const activities = await rds.getRecordFromRDS(
            con, 
            `SELECT * FROM Email_Activity WHERE Attributes LIKE '%${conversationId}%' ORDER BY ThreadId DESC`, 
            []
        );
        
        if (!activities.length) return [];
        
        const thread = await rds.getRecordFromRDS(
            con, 
            `SELECT * FROM Email_Thread WHERE IsActive=? AND ThreadId=?`, 
            [1, Number(activities[0]['ThreadId'])]
        );
        
        return thread;
    } catch (error) {
        console.error('[findActiveThreadByConversationId] Error:', { error: error.message, stack: error.stack, conversationId });
        throw error;
    }
};

const findValidThreadByConversation = async (con, conversationId, customerId) => {
    try {
        const activities = await rds.getRecordFromRDS(
            con,
            `SELECT * FROM Email_Activity WHERE Attributes LIKE ? ORDER BY ThreadId DESC`,
            [`%${conversationId}%`]
        );

        logEmailProcessing('conversation_id_lookup', { 
            customerId 
        }, { 
            conversationId,
            matchCount: activities.length 
        });

        if (!activities.length) return null;

        const thread = await rds.getRecordFromRDS(
            con,
            `SELECT * FROM Email_Thread WHERE IsActive=? AND ThreadId=?`,
            [1, Number(activities[0]['ThreadId'])]
        );

        logEmailProcessing('old_thread_check', { 
            threadId: activities[0]['ThreadId'],
            customerId 
        }, { 
            isActive: thread.length > 0 
        });

        return thread.length ? { thread, activities } : null;
    } catch (error) {
        console.error('[findValidThreadByConversation] Error:', { error: error.message, stack: error.stack, conversationId, customerId });
        throw error;
    }
};

const verifyConversationMatch = async (con, thread, conversationId, customerId) => {
    try {
        const inboundActivities = await rds.getRecordFromRDS(
            con,
            `SELECT * FROM Email_Activity WHERE ThreadId=? AND InitiationMethod=?`,
            [thread.ThreadId, 'INBOUND']
        );

        const matchingActivities = inboundActivities.filter(activity => {
            try {
                const attrs = JSON.parse(activity.Attributes);
                return attrs.conversationId === conversationId;
            } catch {
                return false;
            }
        });

        if (matchingActivities.length) {
            logEmailProcessing('old_thread_conversation_match', { 
                threadId: thread.ThreadId,
                customerId 
            }, { 
                conversationId,
                matchCount: matchingActivities.length 
            });
        }

        return matchingActivities.length > 0;
    } catch (error) {
        console.error('[verifyConversationMatch] Error:', { error: error.message, stack: error.stack, threadId: thread?.ThreadId, conversationId, customerId });
        throw error;
    }
};

const hasDoubleConfigMatch = (activities, toEmail, customerId) => {
    try {
        for (const activity of activities) {
            try {
                const attrs = JSON.parse(activity.Attributes);
                const from = attrs?.from;
                const isMatch = Array.isArray(from) 
                    ? from.includes(toEmail) 
                    : from === toEmail;
                
                if (isMatch) {
                    logEmailProcessing('double_config_match_found', { 
                        toEmail,
                        customerId 
                    }, { 
                        activityId: activity.ActivityId 
                    });
                    return true;
                }
            } catch {
                continue;
            }
        }
        return false;
    } catch (error) {
        console.error('[hasDoubleConfigMatch] Error:', { error: error.message, stack: error.stack, toEmail, customerId, activitiesLength: activities?.length });
        throw error;
    }
};

/**
 * Extracts parent thread ID from conversation result
 */
const extractParentThreadFromConversation = async (con, conversationResult, payload) => {
    if (!conversationResult) return null;
    
    const { thread, activities } = conversationResult;
    
    if (thread.length > 0) {
        for (const threadItem of thread) {
            const hasMatch = await verifyConversationMatch(
                con,
                threadItem,
                payload.conversationId,
                payload.dbName
            );
            
            if (hasMatch) {
                return thread[0]['ThreadId'];
            }
        }
    } else if (activities.length > 0) {
        const parentThreadId = Number(activities[0]['ThreadId']);
        logEmailProcessing('parent_thread_from_inactive', { 
            customerId: payload.dbName 
        }, { 
            parentThreadId,
            conversationId: payload.conversationId 
        });
        return parentThreadId;
    }
    
    return null;
};

/**
 * Corrects finalActive if it contains activities instead of threads
 */
const correctActivityToThread = async (con, finalActive, payload) => {
    const firstItem = finalActive[0];
    if (!firstItem?.ActivityId) return finalActive;
    
    logEmailProcessing('routing_path_correction', { 
        customerId: payload.dbName 
    }, { 
        reason: 'finalActive contains activities, fetching thread records',
        threadId: firstItem.ThreadId 
    });
    
    const threadId = Number(firstItem.ThreadId);
    if (!threadId) return finalActive;
    
    const thread = await rds.getRecordFromRDS(
        con,
        `SELECT * FROM Email_Thread WHERE IsActive=? AND ThreadId=?`,
        [1, threadId]
    );
    
    if (thread.length > 0) {
        logEmailProcessing('routing_path_corrected', { 
            threadId,
            customerId: payload.dbName 
        }, { 
            threadCount: thread.length 
        });
        return thread;
    }
    
    return finalActive;
};

/**
 * Fetches thread by metadata when no active thread exists
 */
const fetchThreadByMetadata = async (con, fromEmail, toEmail, subject) => {
    return await rds.getRecordFromRDS(
        con,
        `SELECT * FROM Email_Thread WHERE IsActive=? AND FromEmail=? AND ToEmail=? AND subject=? ORDER BY ThreadId ASC`,
        [1, fromEmail, toEmail, subject.trim()]
    );
};

/**
 * Applies double config and parent thread rules to active threads
 */
const applyActiveThreadRules = (currentActive, hasDoubleConfig, conversationResult, parentThreadId) => {
    let finalActive = currentActive;
    
    if (hasDoubleConfig && conversationResult?.thread.length > 0) {
        finalActive = conversationResult.thread;
        logEmailProcessing('double_config_with_active_thread', {}, { 
            threadId: finalActive[0]?.ThreadId,
            reason: 'Using active thread from conversation result despite double config' 
        });
        return finalActive;
    }
    
    if (hasDoubleConfig && !conversationResult) {
        finalActive = [];
    }
    
    if (!conversationResult && parentThreadId) {
        finalActive = [];
    }
    
    return finalActive;
};

/**
 * Determines routing path and final active threads
 */
const determineRoutingPath = async (con, finalActive, conversationResult, payload, fromEmail, toEmail, subject) => {
    
    if (finalActive.length > 0 && conversationResult) {
        finalActive = await correctActivityToThread(con, finalActive, payload);
        return { finalActive, path: 'existing_thread_with_conversation_match' };
    }
    
    if (finalActive.length === 0 && payload.ServiceProvider !== 'Outlook') {
        const threadByMetadata = await fetchThreadByMetadata(con, fromEmail, toEmail, subject);
        const path = threadByMetadata.length > 0 ? 'existing_thread_standard' : 'new_thread_outlook';
        return { finalActive: threadByMetadata, path };
    }
    
    if (finalActive.length === 0) {
        return { finalActive, path: 'new_thread_outlook' };
    }
    
    return { finalActive, path: 'existing_thread_standard' };
};

/**
 * Determines email thread routing logic
 */
const determineEmailThreadRouting = async (
    con,
    payload,
    currentActive,
    doubleConfigActivities,
    toEmail,
    fromEmail,
    subject
) => {
    try {
        const conversationResult = await findValidThreadByConversation(
            con,
            payload.conversationId,
            payload.dbName
        );

        const parentThreadId = await extractParentThreadFromConversation(con, conversationResult, payload);
        
        const hasDoubleConfig = hasDoubleConfigMatch(
            doubleConfigActivities,
            toEmail,
            payload.dbName
        );

        let finalActive = applyActiveThreadRules(currentActive, hasDoubleConfig, conversationResult, parentThreadId);
        
        const routingResult = await determineRoutingPath(con, finalActive, conversationResult, payload, fromEmail, toEmail, subject);
        finalActive = routingResult.finalActive;
        const path = routingResult.path;

        return { finalActive, parentThreadId, path };
    } catch (error) {
        console.error('[determineEmailThreadRouting] Error:', { 
            error: error.message, 
            stack: error.stack, 
            conversationId: payload?.conversationId,
            customerId: payload?.dbName,
            toEmail, 
            fromEmail, 
            subject,
            currentActiveLength: currentActive?.length,
            doubleConfigActivitiesLength: doubleConfigActivities?.length
        });
        throw error;
    }
};