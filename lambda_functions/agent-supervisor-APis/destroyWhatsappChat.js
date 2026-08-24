const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, DeleteCommand } = require("@aws-sdk/lib-dynamodb");
const { ConnectClient, StopContactCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const CryptoJS = require("rds/node_modules/crypto-js");
const rds = require('rds');
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("Event Body", event.body);

    let dynamoClient;
    let aesDecrypt = CryptoJS.AES.decrypt(event.headers.instanceid, 'awslambda-aes-encryption-key');
    let instanceId = aesDecrypt.toString(CryptoJS.enc.Utf8);

    let con = await rds.createConnectionwithDB('omningage', false);

    let connectClient;
    let fetchingCustomerData = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSConnectNo = ?`;
    let result = await rds.getRecordFromRDS(con, fetchingCustomerData, [instanceId]);
    await rds.endConnection(con);

    let Region = result[0].Region;
    let Role = result[0].CrossAccountRole;

    if (Role) {
        let stsParams = {
            RoleArn: Role,
            DurationSeconds: 3600,
            RoleSessionName: "Cross-account-role-for-DEV_EU1" // any string
        };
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
        dynamoClient = DynamoDBDocumentClient.from(baseClient);
        connectClient = new ConnectClient({
            region: Region,
            credentials: {
                accessKeyId: accessKeyId,
                secretAccessKey: secretAccessKey,
                sessionToken: sessionToken
            }
        });
    }
    else {
        connectClient = new ConnectClient();
        const baseClient = new DynamoDBClient();
        dynamoClient = DynamoDBDocumentClient.from(baseClient);
    }




    event = JSON.parse(event.body);
    let ContactId = event['contactId'];
    let phonenumber = event?.phonenumber ? event.phonenumber : null;
    let response = rds.response;
    try {
        const params = {
            ContactId: ContactId,
            InstanceId: instanceId
        };
        const stopCommand = new StopContactCommand(params);
        await connectClient.send(stopCommand);
        const fileItem = {
            TableName: process.env.CHAT_DATA_TABLE,
            Key: {
                'phoneNumber': phonenumber,
            }
        };
        const delCommand = new DeleteCommand(fileItem);
        await dynamoClient.send(delCommand);
        response.statusCode = 200;
    }
    catch (error) {
        console.log("Error in destroy WhatsApp chat", error);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        response.body = JSON.stringify({ message: "Record deleted successfully" });
        callback(null, response);
    }
};