const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, DeleteCommand } = require("@aws-sdk/lib-dynamodb");
const { ConnectClient, StopContactCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const CryptoJS = require("rds/node_modules/crypto-js");
const rds = require('rds');
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("E", event);

    let aesDecrypt = CryptoJS.AES.decrypt(event.headers.instanceid, 'awslambda-aes-encryption-key');
    let instanceId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    console.log("instanceId: ", instanceId);
    let response = rds.response;
    let con = await rds.createConnectionwithDB('omningage', false);


    let fetchingCustomerData = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSConnectNo = ?`;
    console.log({ fetchingCustomerData });
    let result = await rds.getRecordFromRDS(con, fetchingCustomerData, [instanceId]);
    console.log({ result });
    await rds.endConnection(con);

    let Region = result[0].Region;
    let Role = result[0].CrossAccountRole;
    let connect, docClient;

    if (Role) {
        console.log("INSIDE ROLE")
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
        connect = new ConnectClient({
            region: Region,
            credentials: {
                accessKeyId: accessKeyId,
                secretAccessKey: secretAccessKey,
                sessionToken: sessionToken
            }
        });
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
        console.log("INSIDE  NOT ROLE")
        connect = new ConnectClient();
        const baseClient = new DynamoDBClient();
        docClient = DynamoDBDocumentClient.from(baseClient);
        console.log({ docClient })
    }


    event = JSON.parse(event.body);
    let ContactId = event['contactId'];
    console.log("ContactId: ", ContactId);

    let SenderID = event.SenderID ? event.SenderID : null;
    console.log("SenderID: ", SenderID);
    try {
        const params = {
            ContactId: ContactId,
            InstanceId: instanceId
        };
        const stopCommand = new StopContactCommand(params);
        await connect.send(stopCommand);
        const fileItem = {
            TableName: process.env.CHAT_DATA_TABLE,
            Key: {
                'SenderID': SenderID,
            }
        };
        const delCommand = new DeleteCommand(fileItem);
        await docClient.send(delCommand);
        response.statusCode = 200;
    }
    catch (error) {
        console.log({
            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        response.body = JSON.stringify({ message: "Record deleted successfully" });
        callback(null, response);
    }
};