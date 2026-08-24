const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand, DeleteCommand, PutCommand } = require("@aws-sdk/lib-dynamodb");
const { ConnectParticipantClient, SendMessageCommand, SendEventCommand } = require("@aws-sdk/client-connectparticipant");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require("rds");
const lambda = new LambdaClient();
const stsClient = new STSClient();

/**
 * Parses webhook event body
 */
const parseWebhookEvent = (event) => {
    return event.body ? event.body : event;
};

/**
 * Extracts status event data from webhook
 */
const extractStatusEvent = (event) => {
    const statusEvent = event.entry?.[0]?.changes?.[0]?.value?.statuses;
    if (!statusEvent?.[0]?.status || !statusEvent[0].recipient_id) {
        return null;
    }
    
    const status = statusEvent[0].status.toLowerCase();
    if (status !== 'delivered' && status !== 'read') {
        return null;
    }
    
    return {
        phoneNumber: "+" + statusEvent[0].recipient_id,
        status
    };
};

/**
 * Extracts message content based on type
 */
const extractMessageContent = (message) => {
    const messageType = message.type;
    let content = '';
    
    if (messageType === 'text') {
        content = message.text.body;
    } else if (messageType === 'location') {
        content = `LocationFromOmningage latitude= ${message.location.latitude} longitude= ${message.location.longitude}`;
        console.log('Location Latitude and longitude', content);
    } else if (messageType === 'image') {
        console.log('Image Object Recieved');
    }
    
    return { content, messageType };
};

/**
 * Extracts message events from webhook
 */
const extractMessageEvents = (event) => {
    const messages = event.entry?.[0]?.changes?.[0]?.value?.messages;
    const contacts = event.entry?.[0]?.changes?.[0]?.value?.contacts;
    
    if (!messages || messages.length === 0) {
        return [];
    }
    
    return messages.map(message => {
        const { content, messageType } = extractMessageContent(message);
        return {
            phoneNumber: '+' + message.from,
            message: content,
            messageType,
            displayName: contacts?.[0]?.profile?.name
        };
    });
};

/**
 * Checks if WhatsApp is enabled for customer
 */
const isWhatsappEnabled = (result) => {
    return result?.[0]?.Whatsapp === 1;
};

/**
 * Handles status event (delivered/read)
 */
const handleStatusEvent = async (statusData) => {
    console.log('Event received', statusData.status);
    
    const { result, docClient, connectparticipant } = await getDynamoDBClient(statusData.phoneNumber);
    console.log({ enabled: result?.[0]?.Whatsapp });
    
    if (isWhatsappEnabled(result)) {
        const results = await getDataFromDynamoDb(statusData.phoneNumber, docClient);
        await sendEvent(results, docClient, statusData.phoneNumber, connectparticipant, statusData.status);
    }
};

/**
 * Handles incoming message event
 */
const handleMessageEvent = async (messageData) => {
    console.log('Message type', messageData.messageType);
    
    const { result, customerId, docClient, connectparticipant, InstanceId } = await getDynamoDBClient(messageData.phoneNumber);
    console.log({ enabled: result?.[0]?.Whatsapp });
    
    if (isWhatsappEnabled(result)) {
        const contactDataObj = {
            phoneNumber: messageData.phoneNumber,
            Message: messageData.message,
            displayName: messageData.displayName,
            MessageType: messageData.messageType,
            customerId,
            InstanceId
        };
        const previousConnectionData = await getPreviousContactData(docClient, connectparticipant, contactDataObj);
        console.log("Prev contact data: " + JSON.stringify(previousConnectionData));
    }
};

exports.handler = async (event, context, callback) => {
    try {
        console.log("EVENT", JSON.stringify(event));
        const parsedEvent = parseWebhookEvent(event);
        
        const statusData = extractStatusEvent(parsedEvent);
        if (statusData) {
            console.log({ statusEvent: statusData });
            await handleStatusEvent(statusData);
            return;
        }
        
        const messageEvents = extractMessageEvents(parsedEvent);
        console.log({ messages: messageEvents });
        
        for (const messageData of messageEvents) {
            await handleMessageEvent(messageData);
        }
    } catch (error) {
        console.error('Handler error:', error);
        throw error;
    }
};
async function getDynamoDBClient(phoneNumber) {
    let conDB = await rds.createConnectionwithDB('omningage', false);
    let InstanceIdresult;
    let customerId;
    let InstanceId;
    ({ InstanceIdresult, customerId, InstanceId } = await getCrossAccountInfo(conDB, phoneNumber));
    console.log({ InstanceId });
    let Region = InstanceIdresult[0].Region;
    let Role = InstanceIdresult[0].CrossAccountRole;

    let docClient, connectparticipant;
    ({ docClient, connectparticipant } = await getClients(Role, docClient, Region, connectparticipant));
    console.log({ connectparticipant });
    console.log({ InstanceId });

    let sql = `Select Whatsapp From Master_Configuration where AWSCustomerID = ?`;
    const result = await rds.getRecordFromRDS(conDB, sql, [customerId]);
    console.log({ result });
    rds.endConnection(conDB);
    return { result, customerId, docClient, connectparticipant, InstanceId };
}

async function getCrossAccountInfo(conDB, phoneNumber) {
    console.log(`getCrossAccountInfo `, phoneNumber);
    let selectDB = `select OmniCustomerID from Customer_Whatsapp where WhatsappToNumber = ?`;
    let customerId = await rds.getRecordFromRDS(conDB, selectDB, [phoneNumber]);
    console.log({ customerId });
    customerId = customerId[0].OmniCustomerID;

    let query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
    let InstanceIdresult = await rds.getRecordFromRDS(conDB, query, [customerId]);
    console.log({ InstanceIdresult });
    let InstanceId = InstanceIdresult[0].AWSConnectNo;
    console.log({ InstanceId });

    console.log("DATABASE", customerId);
    return { InstanceIdresult, customerId, InstanceId };
}

async function getClients(Role, docClient, Region, connectparticipant) {
    console.log("getClients");
    if (Role) {
        console.log("INSIDE ROLE");
        let stsParams = {
            RoleArn: Role,
            DurationSeconds: 3600,
            RoleSessionName: "Cross-account-role-for-DEV_EU1" // any string
        };
        console.log({
            stsParams
        });
        const stsCommand = new AssumeRoleCommand(stsParams);
        const stsResults = await stsClient.send(stsCommand);

        let accessKeyId = stsResults.Credentials.AccessKeyId;
        let secretAccessKey = stsResults.Credentials.SecretAccessKey;
        let sessionToken = stsResults.Credentials.SessionToken;

        const baseClient = new DynamoDBClient({
            region: Region,
            credentials: {
                accessKeyId: accessKeyId,
                secretAccessKey: secretAccessKey,
                sessionToken: sessionToken
            }
        });
        docClient = DynamoDBDocumentClient.from(baseClient);
        connectparticipant = new ConnectParticipantClient({
            region: Region,
            credentials: {
                accessKeyId: accessKeyId,
                secretAccessKey: secretAccessKey,
                sessionToken: sessionToken
            }
        });
    }
    else {
        const baseClient = new DynamoDBClient();
        docClient = DynamoDBDocumentClient.from(baseClient);
        connectparticipant = new ConnectParticipantClient();
    }
    return { docClient, connectparticipant };
}

async function getPreviousContactData(docClient, connectparticipant, contactDataObj) {
    try {
        const { phoneNumber, Message, displayName, MessageType, customerId, InstanceId } = contactDataObj;
        console.log(`getPreviousContactData`, InstanceId);
        let results = await getDataFromDynamoDb(phoneNumber, docClient);
        const messageObj = { results, Message, phoneNumber, displayName, MessageType, customerId, InstanceId };
        await processMessage(docClient, connectparticipant, messageObj);
    }
    catch (error) {
        console.log({ error });
    }
}

async function getDataFromDynamoDb(phoneNumber, docClient) {
    try {
        const params = {
            "TableName": process.env.CHAT_DATA_TABLE,
            "Key": {
                "phoneNumber": phoneNumber,
            },
            ConsistentRead: true,
        };
        console.log(params);
        const command = new GetCommand(params);
        const results = await docClient.send(command);
        console.log("RESULTS", results);
    } catch (error) {
        console.error("Unable to query. Error:", error);
        throw error;
    }
}

async function processMessage(docClient, connectparticipant, messageObj) {
    const { results, Message, phoneNumber, displayName, MessageType, customerId, InstanceId } = messageObj;
    console.log("processMessage ", InstanceId)
    if (results?.Item?.participantToken) {
        console.log("Item:", results.Item);
        let resp = await sendMessage(results, Message, connectparticipant);
        if (resp == 'AccessDeniedException') {
            console.log("in access denied exception if:");
            await checkError(phoneNumber, displayName, Message, MessageType, customerId, InstanceId, docClient);
        }
    }
    else if (results?.Item?.phoneNumber) {
        console.log("do nothing, send in a choice");
    }
    else {
        await initChat(phoneNumber, docClient, displayName, Message, MessageType, customerId, InstanceId);
    }
}

async function initChat(phoneNumber, docClient, displayName, Message, MessageType, customerId, InstanceId) {
    let res = await putNumberFirst(phoneNumber, docClient);
    console.log('Put number first function respond with this: ', res);
    console.log("INVOKE LAMBDA??????");
    const Payload = {
        "customerName": displayName,
        "Phone": phoneNumber,
        "Email": "zeeshan.ahmad@icommunix.com",
        "Message": Message,
        "username": "Whatsapp",
        "phoneNumber": phoneNumber,
        "MessageType": MessageType,
        "CustomerId": customerId,
        "AWSConnectNo": InstanceId
    };
    const params1 = {
        // eslint-disable-next-line no-undef
        FunctionName: process.env.initiateChatLambda,
        InvocationType: "Event",
        Payload: Buffer.from(JSON.stringify(Payload))
    };
    console.log({ params1 });
    const command = new InvokeCommand(params1);
    let data = await lambda.send(command);
    console.log("LAMBDA TRIGGERED", data);
}

async function sendMessage(results, Message, connectparticipant) {
    const params = {
        ConnectionToken: results.Item.participantToken,
        Content: Message,
        ContentType: 'text/plain'
    };
    console.log("params2:", params);
    try {
        const command = new SendMessageCommand(params);
        const data = await connectparticipant.send(command);
        console.log('Message send from webhook', data); // successful response
        return data;
    }
    catch (error) {
        console.log("sendMessage", error); // an error
        const errorCode = error.code;
        console.log("error: ", errorCode);
        return errorCode;

    }
}

async function checkError(phoneNumber, displayName, Message, MessageType, customerId, InstanceId, docClient) {
    const fileItem = {
        // eslint-disable-next-line no-undef
        TableName: process.env.CHAT_DATA_TABLE,
        Key: {
            'phoneNumber': phoneNumber,
        }
    };
    console.log("fileItem: ", fileItem);
    const command = new DeleteCommand(fileItem);
    await docClient.send(command);
    let res = putNumberFirst(phoneNumber, docClient);
    console.log('Put number first function respond with this: ', res);
    console.log("INVOKE LAMBDA??????");
    const payload = {
        "customerName": displayName,
        "Phone": phoneNumber,
        "Email": "zeeshan.ahmad@icommunix.com",
        "Message": Message,
        "username": "Whatsapp",
        "phoneNumber": phoneNumber,
        "MessageType": MessageType,
        "CustomerId": customerId,
        "AWSConnectNo": InstanceId
    };
    const invokeParams = {
        // eslint-disable-next-line no-undef
        FunctionName: process.env.initiateChatLambda,
        InvocationType: "Event",
        Payload: Buffer.from(JSON.stringify(payload))
    };
    const invokeCommand = new InvokeCommand(invokeParams);
    let data = await lambda.send(invokeCommand);
    console.log("LAMBDA TRIGGERED", data);
}

async function putNumberFirst(phoneNumber, docClient) {
    try {
        let params = {
            // eslint-disable-next-line no-undef
            TableName: process.env.CHAT_DATA_TABLE,
            Item: {
                'phoneNumber': phoneNumber
            }

        };
        console.log("PARAMS", params);
        const command = new PutCommand(params);
        const results = await docClient.send(command);
        console.log("Put succeeded.", results);
    } catch (error) {
        console.error("Unable to put new connection data. Error:", error);
        throw error;
    }
}
async function sendEvent(results, docClient, phoneNumber, connectparticipant, status) {

    try {
        let messageId = await getMessageId(docClient, phoneNumber);
        if (messageId) {
            const params = {
                ConnectionToken: results.Item.participantToken,
                ContentType: 'application/vnd.amazonaws.connect.event.message.' + status,
                Content: JSON.stringify({ "messageId": messageId })
            };
            console.log('send event params', params);
            const command = new SendEventCommand(params);
            const data = await connectparticipant.send(command);

            console.log('event published successfully', data); // successful response
        }



    }
    catch (error) {
        console.log("sendEvent ", error);
    }
}

async function getMessageId(docClient, phoneNumber) {
    const params = {
        TableName: process.env.CHAT_DATA_TABLE,
        "Key": {
            "phoneNumber": phoneNumber,
        },
        ConsistentRead: true,
    };
    console.log(params);
    const command = new GetCommand(params);
    const obj = await docClient.send(command);
    console.log({ obj });
    return obj?.Item.lastMessageId;
}