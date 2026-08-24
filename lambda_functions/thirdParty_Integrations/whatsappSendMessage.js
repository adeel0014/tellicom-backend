const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require('rds');
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const CryptoJS = require("rds/node_modules/crypto-js");
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
    console.log("event: ", event)
    let CustomerId
    CustomerId = getCustomerId(event);

    console.log("CustomerId: ", CustomerId);
    let docClient;
    docClient = await getDynamoDbClient(CustomerId);

    let to = event.to ? event.to : event.body.to;
    let type = event.type ? event.type : event.body.type;
    let messageId = event.messageId ? event.messageId : event.body.messageId;
    let text = event.text ? event.text : event.body.text;
    let ApiKeyforWhatsapp = event.WAApiKey ? event.WAApiKey : event.body.WAApiKey;
    let ToNumber = to.slice(1);
    await saveMessageId(docClient, messageId, to);

    const resp = await sendMessageToWhatsapp(ToNumber, type, text, ApiKeyforWhatsapp);
    console.log('Response Variable', resp.data);
    callback(null, JSON.stringify(resp.data));

};
async function sendMessageToWhatsapp(ToNumber, type, text, ApiKeyforWhatsapp) {
    let payload = {
        messaging_product: "whatsapp",
        to: ToNumber,
        type,
        text
    };
    console.log('Payload', payload);
    const options = {
        method: 'POST',
        url: 'https://waba-sandbox.360dialog.io/v1/messages',
        headers: {
            'D360-Api-Key': ApiKeyforWhatsapp,
            'Content-Type': 'application/json'
        },
        data: payload
    };
    console.log('Data object is', options);

    const resp = await axios(options);
    return resp;
}

async function getDynamoDbClient(CustomerId) {
    let docClient;
    let query = `SELECT CrossAccountRole,Region,AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    let con = await rds.createConnectionwithDB('omningage', false);
    let result = await rds.getRecordFromRDS(con, query, [CustomerId]);
    await rds.endConnection(con);
    console.log({ result });

    let Region = result[0].Region;
    let Role = result[0].CrossAccountRole;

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
    }
    else {
        console.log("INSIDE  NOT ROLE");
        const baseClient = new DynamoDBClient();
        docClient = DynamoDBDocumentClient.from(baseClient);
        console.log({ docClient });
    }
    return docClient;
}

function getCustomerId(event) {
    let customerId;
    if (event.headers) {
        let userId = event.headers.userid ? event.headers.userid : null;
        console.log("userId: ", userId);

        let aesDecrypt = CryptoJS.AES.decrypt(userId, 'awslambda-aes-encryption-key');
        customerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    }
    else {
        customerId = event.body.customerid;
    }
    return customerId;
}

async function saveMessageId(docClient, messageId, phoneNumber) {
    try {
        const params = {
            // eslint-disable-next-line no-undef
            TableName: process.env.CHAT_DATA_TABLE,
            Key: {
                'phoneNumber': phoneNumber,
            },
            UpdateExpression: 'set lastMessageId = :value1',
            ExpressionAttributeValues: {
                ':value1': messageId
            },
            ReturnValues: 'UPDATED_NEW'
        };

        console.log("PARAMS", params);
        const command = new UpdateCommand(params);
        const result = await docClient.send(command);
        console.log("Put succeeded.", result);
    } catch (error) {
        console.log('error in saveMessageID ', error);
    }
}