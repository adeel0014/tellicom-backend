const { ConnectParticipantClient, CreateParticipantConnectionCommand, SendMessageCommand } = require("@aws-sdk/client-connectparticipant");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand, DeleteCommand } = require("@aws-sdk/lib-dynamodb");
const { ConnectClient, StartChatContactCommand } = require("@aws-sdk/client-connect");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const moment = require('rds/node_modules/moment');
const WebSocket = require("rds/node_modules/ws");
const stsClient = new STSClient();
const lambda = new LambdaClient();

const rds = require('rds');
let connect, connectparticipant;

exports.handler = async (event, context, callback) => {
    console.log("Received event: " + JSON.stringify(event));

    let body = event;
    console.log("body: " + JSON.stringify(body));
    const phoneNumber = body.phoneNumber;
    const pageId = body.Page;
    const displayName = body.customerName.toLowerCase();
    let con1 = await rds.createConnectionwithDB('omningage', false);
    let sql1 = "SELECT OmniCustomerID FROM Customer_Facebook WHERE FacebookPageId = ?";
    let UserId = await rds.getRecordFromRDS(con1, sql1, [pageId]);
    console.log("UserId", UserId);
    let dbName = UserId[0].OmniCustomerID;
    console.log("check", dbName)
    await rds.endConnection(con1);
    let docClient;
    let connection = await rds.createConnectionwithDB('omningage', false);
    let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
    let result1 = await rds.getRecordFromRDS(connection, sql_query, [dbName]);
    console.log({
        sql_query
    });
    let Region = result1[0].Region;
    let Role = result1[0].CrossAccountRole;
    await rds.endConnection(connection);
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
        console.log("stsResults: ", stsResults);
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
        connectparticipant = new ConnectParticipantClient({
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
        connectparticipant = new ConnectParticipantClient();
        const baseClient = new DynamoDBClient();
        docClient = DynamoDBDocumentClient.from(baseClient);
    }

    let con = await rds.createConnectionwithDB(dbName, false);
    let sql = `SELECT FacebookPageId,FacebookPageAccessToken, ContactFlowId FROM Organization_Facebook WHERE FacebookPageId = ?;`;

    let resultt = await rds.getRecordFromRDS(con, sql, [pageId]);
    console.log("RESULT", resultt);
    await rds.endConnection(con);
    if (resultt.length > 0) {
        const ContactFlowId = resultt[0].ContactFlowId;
        console.log("CF ID: " + ContactFlowId);
        const result = {};
        result.phoneNumber = phoneNumber;
        const pageid = resultt[0].FacebookPageId;
        const PAGE_TOKEN = resultt[0].FacebookPageAccessToken;

        console.log({ ContactFlowId });
        console.log({ pageid });
        console.log({ PAGE_TOKEN });

        let conDB = await rds.createConnectionwithDB('omningage', false);
        let instanceIdQuery = 'SELECT AWSConnectNo FROM OmniCustomerDetails WHERE AWSCustomerID = (SELECT OmniCustomerID FROM Customer_Facebook WHERE FacebookPageId = ?)';
        const res = await rds.getRecordFromRDS(conDB, instanceIdQuery, [pageId]);
        console.log({ res });
        await rds.endConnection(conDB);
        let instanceId = res[0].AWSConnectNo;

        result.instanceId = instanceId;

        // Check ddb for the current chat. if there is no S3 location then the chat is in progress.

        try {
            let startChatResult = await startChatContact(
                ContactFlowId,
                phoneNumber,
                body,
                instanceId,
                pageId,
                docClient,
                connect
            );
            result.startChatResult = startChatResult;
            console.log("start chat result " + JSON.stringify(startChatResult));

            const ParticipantToken = startChatResult.ParticipantToken;

            let createParticipantResult = await createParticipantConnection(
                ParticipantToken
            );
            let connectionToken = createParticipantResult.ConnectionCredentials.ConnectionToken;
            let url = createParticipantResult["Websocket"]["Url"];
            let expiry = createParticipantResult["Websocket"]["ConnectionExpiry"];
            console.log("url:", url);
            console.log("Exp:", expiry);

            // Send the first message
            const firstMessageParams = {
                ConnectionToken: connectionToken,
                Content: body.Message, // The initial message content
                ContentType: 'text/plain'
            };
            const command = new SendMessageCommand(firstMessageParams);
            const response = await connectparticipant.send(command);
            console.log("First message sent successfully:", JSON.stringify(response));

            const connection = new WebSocket(url);
            connection.onopen = function (e) {
                console.log("[open] Connection established");
                console.log("Sending to server");
                connection.send(
                    '{"topic":"aws/subscribe","content":{"topics":["aws/chat"]}}'
                );
                console.log("Sent to the server");
            };
            connection.onerror = (error) => {
                console.log(`WebSocket error: ${JSON.stringify(error)}`);
            };
            connection.onmessage = async (e) => {
                let data = JSON.parse(e.data);
                console.log("INVOKE LAMBDA??????", data.content);
                let content = data.content;
                console.log("Content22:", content);
                let role = content?.status ? "startChat" : null;
                role = !role ? JSON.parse(content).ParticipantRole : null;
                let Type = role ? JSON.parse(content).Type : null;
                console.log("ROLE OF USER", role);
                if ((role === 'AGENT' || role === 'SYSTEM') && Type === "MESSAGE") {

                    const params = {
                        ConnectionToken: ParticipantToken,
                        Content: body.Message,
                        ContentType: 'text/plain'
                    };
                    const sendMsgCommand = new SendMessageCommand(params);
                    const resp = await connectparticipant.send(sendMsgCommand);
                    console.log("Message sent successfully:", JSON.stringify(resp));

                    const Payload = {
                        "id": phoneNumber,
                        "text": JSON.parse(content).Content,
                        "pageToken": pageid
                    };
                    console.log('On message invoke sendmessage lambda', { Payload });
                    const params4 = {
                        FunctionName: process.env.FunctionName,
                        InvocationType: "Event",
                        Payload: Buffer.from(JSON.stringify(Payload))
                    };
                    const command = new InvokeCommand(params4);
                    await lambda.send(command);
                }
                // participant joined the chat message
                else if (role === 'AGENT' && JSON.parse(content).ContentType === 'application/vnd.amazonaws.connect.event.participant.joined') {
                    console.log('Enter in else if');
                    let agentjoinedchat = JSON.parse(content).DisplayName + ' has joined the chat';
                    const joined = {
                        "id": phoneNumber,
                        "text": agentjoinedchat,
                        "pageToken": pageid
                    };
                    console.log("joined invoke sendmessage lambda", JSON.stringify(joined));
                    const params1 = {
                        FunctionName: process.env.FunctionName,
                        InvocationType: "Event",
                        Payload: Buffer.from(JSON.stringify(joined))
                    };
                    const command = new InvokeCommand(params1);
                    await lambda.send(command);
                    let responseonconnectionclose = connection.close();
                    console.log('Connection Close response', responseonconnectionclose);
                }
            };

            let status = await updateConnectionData(
                startChatResult,
                phoneNumber,
                displayName,
                connectionToken,
                docClient
            );

            console.log("put was successful? " + status);
            callback(null, buildSuccessfulResponse(result));

        }
        catch (err) {
            console.log("caught error " + err);

            callback(null, buildResponseFailed(err));
        }
    }
    else {
        const fileItem = {
            TableName: process.env.CHAT_DATA_TABLE,
            Key: {
                'SenderID': phoneNumber,
            }
        };
        const command = new DeleteCommand(fileItem);
        const result = await docClient.send(command);
        console.log("Number Deleted Successfully :", result);
    }
};

async function startChatContact(contactFlowId, SenderID, body, instanceId, PAGE_TOKEN, docClient, connect) {
    try {
        const startChat = {
            InstanceId: instanceId != "" ? instanceId : process.env.INSTANCE_ID,
            ContactFlowId: contactFlowId != "" ? contactFlowId : process.env.CONTACT_FLOW_ID,
            Attributes: {
                "customerName": body.firstName,
                "firstName": body.firstName,
                "lastName": body.lastname,
                "Phone": SenderID,
                "message": body.Message,
                "channel": "FACEBOOK",
                "phoneNumber": SenderID,
                "username": body.username,
                "pagetoken": PAGE_TOKEN,
                InitiationMethod: "INBOUND"
            },
            ParticipantDetails: {
                DisplayName: "FACEBOOK"
            },
            "SupportedMessagingContentTypes": ["text/plain", "text/markdown"]
        };
        console.log("Object-Compiled", startChat);
        const command = new StartChatContactCommand(startChat);
        return await connect.send(command);
    } catch (error) {
        console.log("Error starting the chat. with connect.startchatcontact", error);
        throw error;
    }
}

async function createParticipantConnection(ParticipantToken) {
    try {
        const startParticipantConnection = {
            ParticipantToken: ParticipantToken,
            Type: ["WEBSOCKET", "CONNECTION_CREDENTIALS"],
        };
        console.log(
            "Participant Connection Object-Compiled ",
            startParticipantConnection
        );
        const command = new CreateParticipantConnectionCommand(startParticipantConnection);
        const response = await connectparticipant.send(command);
        console.log("Participant connection succeeded:" + JSON.stringify(response));
        return response;
    } catch (error) {
        console.log("Error starting the chat.", error);
        throw error;
    }
}

async function updateConnectionData(startChatResult, phoneNumber, displayName, ParticipantToken, docClient) {
    try {
        let params = {};
        const ContactId = startChatResult.ContactId;
        console.log("setting current contact id " + ContactId);
        console.log("Here are the arguments:", ContactId, phoneNumber, displayName);
        params = {
            TableName: process.env.CHAT_DATA_TABLE,
            Item: {
                'SenderID': phoneNumber,
                'contactId': ContactId,
                'displayName': displayName,
                'date': moment().format("YYYY-MM-DD hh:mm:ss"),
                'participantToken': ParticipantToken,
            }
        };
        console.log("PARAMS", params);
        const command = new PutCommand(params);
        const results = await docClient.send(command);
        console.log("Put succeeded.", results);
    } catch (error) {
        console.log("Error while updating contact data:", error);
        throw error;
    }
}

function buildSuccessfulResponse(result) {
    const response = {
        statusCode: 200,
        headers: {
            "Access-Control-Allow-Origin": "*",
            "Content-Type": "application/json",
            "Access-Control-Allow-Credentials": true,
            "Access-Control-Allow-Headers": "Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token",
        },
        body: JSON.stringify({
            data: result,
        }),
    };
    console.log("RESPONSE" + JSON.stringify(response));
    return response;
}

function buildResponseFailed(err) {
    const response = {
        statusCode: 500,
        headers: {
            "Access-Control-Allow-Origin": "*",
            "Content-Type": "application/json",
            "Access-Control-Allow-Credentials": true,
            "Access-Control-Allow-Headers": "Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token",
        },
        body: JSON.stringify({
            data: {
                Error: err,
            },
        }),
    };
    return response;
}