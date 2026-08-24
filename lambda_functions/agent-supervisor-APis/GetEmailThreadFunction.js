const rds = require("rds");
const { S3Client, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const s3Client = new S3Client();

function extractRequestParams(event) {
  const UserId = event?.headers?.userid;
  const ThreadId = event?.queryStringParameters?.threadId || null;
  const customerId = rds.decrypt(UserId);
  console.log("ThreadId: ", ThreadId);
  return { UserId, ThreadId, customerId };
}

async function fetchThreadData(conDB, ThreadId) {
  const query = `SELECT ThreadId, ToEmail, FromEmail, Subject, DateTime, IsActive,ParentThreadId     
                 FROM Email_Thread
                 where ThreadId = ${ThreadId};`;
  console.log("query: ", query);
  const transcript = await rds.getRecordFromRDS(conDB, query);
  console.log({ transcript });
  console.log("LENGTH", transcript.length);
  return transcript;
}

async function fetchActivities(conDB, ThreadId) {
  const query = `SELECT ActivityId, ActivityTime, TEXT, MessageText, Attributes, Type, MessageId, AttachmentsUrl,OutlookMessageID
    FROM Email_Activity
    WHERE ThreadId = ${ThreadId} and InitiationMethod != 'TRANSFER'`;
  console.log("query: ", query);
  const transcript = await rds.getRecordFromRDS(conDB, query);
  console.log({ transcript });
  console.log("LENGTH", transcript.length);
  return transcript;
}

function parseAttachmentKeys(attachmentsUrl) {
  try {
    // Try parsing as JSON array first (new format: ["key1","key2"])
    const parsed = JSON.parse(attachmentsUrl);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (error) {
    // Not valid JSON, handle as legacy format
    console.log("AttachmentsUrl is not a valid JSON array, trying legacy format: ", error, attachmentsUrl);
  }
  
  // Legacy format: [key1,key2] or [key1, key2]
  const trimmed = attachmentsUrl.slice(1, -1);
  if (!trimmed) return [];
  return trimmed.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
}

async function processAttachments(activity, conversationId, customerId) {
  if (activity.AttachmentsUrl == null) {
    return { attachments: [], attachmentsToPreview: [] };
  }
  
  const attachmentKeys = parseAttachmentKeys(activity.AttachmentsUrl);
  console.log({attachmentKeys});
  const attachmentsToPreview = await getSignedUrlsFromS3(attachmentKeys, conversationId, customerId);
  
  return {
    attachments: activity.AttachmentsUrl,
    attachmentsToPreview: attachmentsToPreview.map(item => ({
      attachmentName: item.filename,
      attachmentURL: item.signedUrl
    }))
  };
}

function parseActivityAttributes(activity) {
  if (!activity.Attributes) return { att: null, conversationId: null };
  
  const att = JSON.parse(activity.Attributes);
  att.to = att.to.map(toEmails => toEmails.toLowerCase());
  const conversationId = att?.conversationId || null;
  return { att, conversationId };
}

function checkHasHistory(text) {
  if (!text || typeof text !== 'string') return false;
  
  const historyPatterns = [
    /<div class="gmail_quote"/i,
    /<div id="divRplyFwdMsg"/i,
    /From:.*Sent:.*To:.*Subject:/is,
    /<hr[^>]*id="divRplyFwdMsg"/i,
    /-----Original Message-----/i,
    /<blockquote[^>]*type="cite"/i
  ];
  
  return historyPatterns.some(pattern => pattern.test(text));
}

async function transformActivity(activity, conversationId, customerId) {
  console.log({ check: activity });
  const { att, conversationId: activityConversationId } = parseActivityAttributes(activity);
  const currentConversationId = conversationId || activityConversationId;
  
  const { attachments, attachmentsToPreview } = await processAttachments(activity, currentConversationId, customerId);
  const hasHistory = checkHasHistory(activity.TEXT);
  
  return {
    activityId: activity.ActivityId,
    activityTime: activity.ActivityTime,
    text: activity.TEXT,
    messageText: activity.MessageText,
    type: activity.Type,
    messageId: activity.MessageId,
    att,
    messageIdOutlook: activity.OutlookMessageID,
    attachments,
    attachmentsToPreview,
    conversationId: currentConversationId,
    hasHistory
  };
}

async function processActivities(Activities, customerId) {
  const Act = [];
  let conversationId = null;
  
  for (const activity of Activities) {
    const transformedActivity = await transformActivity(activity, conversationId, customerId);
    conversationId = transformedActivity.conversationId || conversationId;
    Act.push(transformedActivity);
  }
  
  return { Act, conversationId };
}

function updateThreadFromEmail(Thread, allActivities) {
  if (allActivities.length === 2) {
    const lastAgentRecord = allActivities.reverse().find(record => record.type === "agent");
    console.log(lastAgentRecord);
    if (lastAgentRecord) {
      const { from, to } = lastAgentRecord.att;
      Thread.FromEmail = to[0];
      console.log("From:", from);
      console.log("To:", to);
      return;
    }
    console.log("No agent found.");
    const lastCustomerRecord = allActivities.reverse().find(record => record.type === "customer");
    if (lastCustomerRecord) {
      const { from, to } = lastCustomerRecord.att;
      Thread.FromEmail = from[0];
      console.log("From:", from);
      console.log("To:", to);
    }
    return;
  }
  
  const lastCustomerRecord = allActivities.reverse().find(record => record.type === "customer");
  if (lastCustomerRecord) {
    const { from, to } = lastCustomerRecord.att;
    Thread.FromEmail = from[0];
    console.log("From:", from);
    console.log("To:", to);
  } else {
    console.log("No customer records found.");
  }
}

function buildResponse(Thread, Act, conversationId) {
  return {
    threadId: Thread.ThreadId,
    toEmail: Thread.ToEmail,
    fromEmail: Thread.FromEmail,
    subject: Thread.Subject,
    conversationId,
    dateTime: Thread.DateTime,
    ParentThreadId: Thread.ParentThreadId,
    activities: Act,
    isActive: Thread.IsActive !== 0
  };
}

function buildSuccessResponse(Response) {
  const response = rds.response;
  response.statusCode = 200;
  response.body = JSON.stringify(Response);
  return response;
}

function buildNotFoundResponse() {
  const response = rds.response;
  response.statusCode = 404;
  response.body = JSON.stringify({ message: "No thread found" });
  return response;
}

function buildErrorResponse(error) {
  const response = rds.response;
  response.statusCode = error.statusCode || 500;
  response.body = JSON.stringify(error);
  return response;
}

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const { UserId, ThreadId, customerId } = extractRequestParams(event);
  const conDB = await rds.createConnectionwithDB(UserId, true);
  
  try {
    console.log("in try");
    const threadData = await fetchThreadData(conDB, ThreadId);
    
    if (threadData.length === 0) {
      return buildNotFoundResponse();
    }
    
    const Thread = threadData[0];
    console.log({ Thread });
    
    const Activities = await fetchActivities(conDB, ThreadId);
    const { Act, conversationId } = await processActivities(Activities, customerId);
    
    const allActivities = JSON.parse(JSON.stringify(Act));
    updateThreadFromEmail(Thread, allActivities);
    
    const Response = buildResponse(Thread, Act, conversationId);
    console.log({ Response });
    
    return buildSuccessResponse(Response);
  } catch (error) {
    console.log("ERROR", error);
    const errorResponse = buildErrorResponse(error);
    callback(null, errorResponse);
    return errorResponse;
  } finally {
    await rds.endConnection(conDB);
  }
};

async function resolveAttachmentKey(item, conversationId, customerId) {
  const trimmedItem = item.trim();
  
  if (!conversationId) {
    return trimmedItem;
  }
  
  const firstKey = `${customerId}/${conversationId}/${trimmedItem}`;
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: process.env.EmailBucket, Key: firstKey }));
    return firstKey;
  } catch (headError) {
    console.log("First attachment key not found, trying legacy key: ", { trimmedItem, headError });
    try {
      await s3Client.send(new HeadObjectCommand({ Bucket: process.env.EmailBucket, Key: trimmedItem }));
      return trimmedItem;
    } catch (legacyError) {
      console.log("Attachment not found at either key, skipping: ", { trimmedItem, legacyError });
      return null;
    }
  }
}

async function generateSignedUrl(item, finalKey) {
  const command = new GetObjectCommand({ Bucket: process.env.EmailBucket, Key: finalKey });
  console.log({ command });
  const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 604800 });
  return { filename: item, signedUrl };
}

async function getSignedUrlsFromS3(attachmentKeys, conversationId, customerId) {
  const signedUrlsList = [];
  console.log(attachmentKeys, typeof attachmentKeys);
  
  try {
    if (attachmentKeys.length === 0) return signedUrlsList;
    
    for (const item of attachmentKeys) {
      const finalKey = await resolveAttachmentKey(item, conversationId, customerId);
      if (!finalKey) continue;
      
      const signedUrlData = await generateSignedUrl(item, finalKey);
      signedUrlsList.push(signedUrlData);
    }
  } catch (error) {
    console.log('Error while generating signed URLs for attachments', error);
  }
  return signedUrlsList;
}
