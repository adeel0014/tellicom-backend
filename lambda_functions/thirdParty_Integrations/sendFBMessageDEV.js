const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, DeleteCommand } = require("@aws-sdk/lib-dynamodb");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require("rds");
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
    console.log("Event:", event);

    let PAGE_TOKEN = event['pageToken'] ? event['pageToken'] : event['body']['pageToken'];
    let id = event['id'] ? event['id'] : event['body']['id'];
    let text = event['text'] ? event['text'] : event['body']['text'];

    let con = await rds.createConnectionwithDB('omningage', false);
    let sql = `Select * FROM Customer_Facebook  where FacebookPageId = ?`;
    const result = await rds.getRecordFromRDS(con, sql, [PAGE_TOKEN]);
    console.log("result", result);
    let dbName = result[0].OmniCustomerID;
    console.log("check", dbName)
    let docClient;
    let getCrossAccountRole = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
    let crossAccountResult = await rds.getRecordFromRDS(con, getCrossAccountRole, [dbName]);
    console.log({
        crossAccountResult
    });
    let Region = crossAccountResult[0].Region;
    let Role = crossAccountResult[0].CrossAccountRole;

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

        const baseClient = new DynamoDBClient({
            region: Region,
            credentials: {
                accessKeyId: stsResults.Credentials.AccessKeyId,
                secretAccessKey: stsResults.Credentials.SecretAccessKey,
                sessionToken: stsResults.Credentials.SessionToken
            }
        });
        docClient = DynamoDBDocumentClient.from(baseClient);
    }
    else {
        console.log("INSIDE  NOT ROLE")
        const baseClient = new DynamoDBClient();
        docClient = DynamoDBDocumentClient.from(baseClient);
        console.log({ docClient })
    }




    console.log({ result });
    if (!result[0]) {
        await rds.endConnection(con);
        callback(null, 'Error, wrong page token');
    }
    let CustomerDb = `${result[0].OmniCustomerID}`;

    console.log(CustomerDb);
    let end = await rds.endConnection(con);
    console.log({ end });

    let payload = {
        "recipient": {
            "id": id
        },
        "message": {
            "text": text
        }
    };

    let dbConnection = await rds.createConnectionwithDB(CustomerDb, false);
    let sql_query = `SELECT FacebookPageAccessToken FROM Organization_Facebook where FacebookPageId = ?`;
    const resultt = await rds.getRecordFromRDS(dbConnection, sql_query, [PAGE_TOKEN]);
    console.log({ resultt });
    let AccessToken = resultt[0].FacebookPageAccessToken;
    await rds.endConnection(dbConnection);
    console.log('Payload is', payload);
    const options = {
        method: 'POST',
        url: 'https://graph.facebook.com/v9.0/me/messages?access_token=' + AccessToken,
        headers: {
            'Content-Type': 'application/json'
        },
        data: payload
    };
    console.log('Data object is', options);

    const resp = await axios(options);
    if (resp.data) {
        if (text.toLowerCase().includes('out of hours')) {
            let fileItem = {
                // eslint-disable-next-line no-undef
                TableName: process.env.CHAT_DATA_TABLE,
                Key: {
                    'SenderID': id,
                }
            };
            const command = new DeleteCommand(fileItem);
            await docClient.send(command);
        }
        callback(null, JSON.stringify(resp.data));
    }
    else {
        callback(null, 'Error In Query');
    }
    console.log('Reponse Variable', resp);
};