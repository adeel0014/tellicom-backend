const { ConnectParticipantClient, CreateParticipantConnectionCommand } = require("@aws-sdk/client-connectparticipant");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand, DeleteCommand } = require("@aws-sdk/lib-dynamodb");
const { ConnectClient, StartChatContactCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const moment = require("rds/node_modules/moment");
const WebSocket = require("rds/node_modules/ws");
const rds = require('rds');
const stsClient = new STSClient();
const lambda = new LambdaClient();

let connectparticipant;


exports.handler = async (event, context, callback) => {
    try {
        console.log("Received event: " + JSON.stringify(event));
        let docClient;
        let dbName = event.CustomerId;
        let con = await rds.createConnectionwithDB(event.CustomerId, false);

        let body = event;
        console.log("body: " + JSON.stringify(body));
        const phoneNumber = body.phoneNumber;
        const displayName = body.customerName.toLowerCase();
        const sender = body.sender;
        let mySql = `SELECT WhatsappToNumber,Api_Key, AuthToken, SID, Provider, ContactFlowId FROM Organization_Whatsapp
                 WHERE WhatsappToNumber = ?`;

        let resultt = await rds.getRecordFromRDS(con, mySql, [phoneNumber]);
        console.log("Query That Executed: ", mySql);
        console.log("resultt: ", resultt);


        console.log("RESULT", resultt);
        await rds.endConnection(con);
        if (resultt.length > 0) {
            let contactFlowId = resultt[0].ContactFlowId;
            let Whatsapapikey = resultt[0].Api_Key;
            let authToken = resultt[0].AuthToken;
            let acountSID = resultt[0].SID;
            let provider = resultt[0].Provider;
            body.Email = resultt[0].Email;
            console.log("CF ID: " + contactFlowId);
            const instanceId = body.AWSConnectNo;
            console.log("Instance ID: " + instanceId);


            let conDB = await rds.createConnectionwithDB('omningage', false);

            let awsConnectNo = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSConnectNo = ?`;
            let InstanceIdresult = await rds.getRecordFromRDS(conDB, awsConnectNo, [instanceId]);
            console.log({ InstanceIdresult });
            let InstanceId = InstanceIdresult[0].AWSConnectNo;
            console.log({ InstanceId });


            console.log("AWS Connect No: ", awsConnectNo);
            let Region = InstanceIdresult[0].Region;
            let Role = InstanceIdresult[0].CrossAccountRole;
            await rds.endConnection(conDB);
            let connect;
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
                connect = new ConnectClient();
                connectparticipant =  new ConnectParticipantClient();
                const baseClient = new DynamoDBClient();
                docClient = DynamoDBDocumentClient.from(baseClient);
            }

            const result = {};
            console.log("result0: ", result);
            result.phoneNumber = phoneNumber;
            result.instanceId = instanceId;
            console.log("result1: ", result);
            const enabled = resultt[0].Whatsapp;

            console.log({ enabled });


            // Check ddb for the current chat. if there is no S3 location then the chat is in progress.

            try {
                const startChatObj = { instanceId, Whatsapapikey, acountSID, authToken, provider, sender };
                let startChatResult = await startChatContact(connect, contactFlowId, body, startChatObj);
                result.startChatResult = startChatResult;
                console.log("start chat result " + JSON.stringify(startChatResult));
                const ParticipantToken = startChatResult.ParticipantToken;

                let createParticipantResult = await createParticipantConnection(
                    ParticipantToken, connectparticipant
                );
                let connectionToken = createParticipantResult.ConnectionCredentials.ConnectionToken;
                console.log({ connectionToken })
                let url = createParticipantResult["Websocket"]["Url"];
                let expiry = createParticipantResult["Websocket"]["ConnectionExpiry"];

                console.log("url:", url);
                console.log("Exp:", expiry);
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
                    console.log("role: ", role);
                    role = !role ? JSON.parse(content).ParticipantRole : null;
                    console.log("role after parse: ", role);
                    let Type = role ? JSON.parse(content).Type : null;
                    console.log("ROLE OF USER", role);
                    if ((role === 'AGENT' || role === 'SYSTEM') && Type === "MESSAGE") {
                        const Payload = {
                            "body": {
                                "to": resultt[0].WhatsappToNumber,
                                "type": "text",
                                "text": {
                                    "body": JSON.parse(content).Content
                                },
                                "WAApiKey": Whatsapapikey,
                                "provider": provider,
                                "authToken": authToken,
                                "acountSID": acountSID,
                                "sender": sender,
                                "customerid": dbName
                            }
                        };
                        console.log('On message invoke sendmessage lambda', { Payload });
                        const invokeParams = {
                            FunctionName: process.env.sendMessageLambda,
                            InvocationType: "Event",
                            Payload: Buffer.from(JSON.stringify(Payload))
                        };
                        const command = new InvokeCommand(invokeParams);
                        await lambda.send(command);
                    }
                    // participant joined the chat message
                    else if (role === 'AGENT' && JSON.parse(content).ContentType === 'application/vnd.amazonaws.connect.event.participant.joined') {
                        console.log('Enter in else if');
                        let agentjoinedchat = JSON.parse(content).DisplayName + ' has joined the chat';
                        const joined = {
                            "body": {
                                "to": resultt[0].WhatsappToNumber,
                                "type": "text",
                                "text": {
                                    "body": agentjoinedchat
                                },
                                "WAApiKey": Whatsapapikey,
                                "provider": provider,
                                "authToken": authToken,
                                "acountSID": acountSID,
                                "sender": sender,
                                "customerid": dbName
                            }
                        };
                        console.log("joined invoke sendmessage lambda", JSON.stringify(joined));
                        const invokeParams = {
                            FunctionName: process.env.sendMessageLambda,
                            InvocationType: "Event",
                            Payload: Buffer.from(JSON.stringify(joined))
                        };
                        const command = new InvokeCommand(invokeParams);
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
                    'phoneNumber': phoneNumber,
                }
            };
            if (!docClient) {
                throw new Error("DynamoDB DocumentClient is not initialized!");
            }
            const command = new DeleteCommand(fileItem);
            let result = await docClient.send(command);
            console.log("Number Deleted Successfully :", result);
        }
    }
    catch (err) {
        console.log("Error while initiating Whatsapp chat:", err);
    }
};

async function startChatContact(connect, contactFlowId, body, startChatObj) {
    try {
        const { instanceId, Whatsapapikey, acountSID, authToken, provider, sender } = startChatObj;
        console.log("instanceId: ", instanceId);
        console.log("contactFlowId: ", contactFlowId);
        console.log("Inside StartChatContact Function....");
        const startChat = {
            InstanceId: instanceId != "" ? instanceId : process.env.INSTANCE_ID,
            ContactFlowId: contactFlowId != "" ? contactFlowId : process.env.CONTACT_FLOW_ID,
            Attributes: {
                customerName: body["customerName"],
                channel: "WHATSAPP",
                firstName: body["firstName"],
                lastName: body["lastName"],
                Phone: body["Phone"],
                Email: body["Email"],
                message: body["Message"],
                MessageType: body["MessageType"],
                username: body["username"],
                customerId: body["CustomerId"],
                WhatsappAPIKey: Whatsapapikey,
                InitiationMethod: "INBOUND",
                acountSID: acountSID,
                authToken: authToken,
                provider: provider,
                sender: sender


            },
            ParticipantDetails: {
                DisplayName: body["customerName"],
            },
            "SupportedMessagingContentTypes": ["text/plain", "text/markdown"]
        };
        console.log("Object-Compiled", startChat);
        const command = new StartChatContactCommand(startChat);
        return await connect.send(command);
    } catch (error) {
        console.log("Error while initiationing Chat:",error);
        throw error; 
    }
}

async function createParticipantConnection(ParticipantToken, connectparticipant) {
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
                'contactId': ContactId,
                'phoneNumber': phoneNumber,
                'displayName': displayName,
                'date': moment().format("YYYY-MM-DD hh:mm:ss"),
                'participantToken': ParticipantToken,
            }
    
        };
        const command = new PutCommand(params);
        const results = await docClient.send(command);  
        console.log("Put succeeded.", results); 
    } catch (error) {
        console.log("Unable to put new connection data:", error);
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
