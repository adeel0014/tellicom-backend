'use strict';
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand, DeleteCommand, PutCommand } = require("@aws-sdk/lib-dynamodb");
const { ConnectParticipantClient, SendMessageCommand } = require("@aws-sdk/client-connectparticipant");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
let rds = require("rds");
const stsClient = new STSClient();
const lambda = new LambdaClient();

exports.handler = async (event, context, callback) => {

  event = event.body ? event.body : event
  console.log({ event })
  console.log(JSON.stringify(event))
  let pageId = event.entry[0].messaging[0].recipient.id;
  let con = await rds.createConnectionwithDB('omningage', false);
  let sql = `Select Master_Configuration.Facebook, Customer_Facebook.OmniCustomerID
    FROM Customer_Facebook
    LEFT OUTER JOIN Master_Configuration ON Master_Configuration.AWSCustomerID = Customer_Facebook.OmniCustomerID
    where Customer_Facebook.FacebookPageId = ?`;
  const result = await rds.getRecordFromRDS(con, sql, [pageId]);
  console.log({ result });
  if (!result[0]) {
    await rds.endConnection(con);
    callback(null, 'Error, wrong page token');
  }
  let dbName = result[0].OmniCustomerID;
  console.log({ dbName });
  let enabled = result[0].Facebook;
  let docClient;
  let connectparticipant;
  let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
  let result1 = await rds.getRecordFromRDS(con, sql_query, [dbName]);
  console.log({
    sql_query
  });
  let Region = result1[0].Region;
  let Role = result1[0].CrossAccountRole;
  await rds.endConnection(con);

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

  let tokenCon = await rds.createConnectionwithDB(dbName, false);
  let pageTokenQuery = 'SELECT FacebookPageAccessToken FROM Organization_Facebook where FacebookPageId = ?';
  const resultToken = await rds.getRecordFromRDS(tokenCon, pageTokenQuery, [pageId]);
  console.log({ resultToken });
  if (!resultToken[0]) {
    await rds.endConnection(tokenCon);
    callback(null, "Error");
  }

  let PAGE_TOKEN = resultToken[0].FacebookPageAccessToken;
  console.log({ PAGE_TOKEN });
  await rds.endConnection(tokenCon);


  console.log({ enabled });
  event = JSON.parse(JSON.stringify(event))
  console.log('Event Brings the Following', event);
  const messagingEvents = event.entry[0].messaging;
  for (let i = 0; i < messagingEvents.length; i++) {
    const messagingEvent = messagingEvents[i];
    console.log('MessagingEvent Brings Following', messagingEvent);

    let sender = messagingEvent.sender.id;
    let messageid = messagingEvent.message.mid;
    if (messagingEvent?.message?.text) {
      const text = messagingEvent.message.text;
      console.log("Receive a message: " + text);
      if (enabled === 1) {
        getPreviousContactData(messageid, sender, pageId, text, PAGE_TOKEN, docClient, connectparticipant);
        callback(null, "Done");
      }

    }
  }

  callback(null, event);


};

async function getUserDetails(FBSenderID, PAGE_TOKEN) {
  console.log('Get User Details', PAGE_TOKEN, FBSenderID);

  const promise = axios.get(`https://graph.facebook.com/${FBSenderID}?fields=from&access_token=${PAGE_TOKEN}`);


  // using .then, create a new promise which extracts the data
  const dataPromise = promise.then((response) => response.data);

  return dataPromise;
}

// Putting Records in DB and Hitting Second lambda testing methoed

async function getPreviousContactData(messageId, SenderID, pageId, IncomMessage, PAGE_TOKEN, docClient, connectparticipant) {
  console.log('GetPrevious Contact Data');
  let Detaill = await getUserDetails(messageId, PAGE_TOKEN);
  console.log("detailsssss::::", Detaill.from.name);

  Detaill.name = Detaill.from.name;
  Detaill.first_name = Detaill.from.name;
  Detaill.last_name = Detaill.from.name;
  console.log('Customer Details fetch are', Detaill);
  let displayName = Detaill.from.name;
  let firstname = Detaill.first_name;
  let lastname = Detaill.last_name;
  console.log('Display Name Is', displayName);
  const params = {
    // eslint-disable-next-line no-undef
    TableName: process.env.TableName,
    "Key": {
      "SenderID": SenderID,
    },
    ConsistentRead: true,
  };
  console.log(params);
  const command = new GetCommand(params);
  const results = await docClient.send(command);
  console.log("Get Item Result:", results);
  console.log("Item:", results.Item);
  if (results?.Item?.participantToken) {
    const params = {
      ConnectionToken: results.Item.participantToken,
      Content: IncomMessage,
      ContentType: 'text/plain'
    };
    console.log("params: ", params);
    try {
      const command = new SendMessageCommand(params);
      const response = await connectparticipant.send(command);
      console.log("Participant connection succeeded: ", JSON.stringify(response));
    } catch (error) {
      console.log("Error starting the chat.", error);
      const errorCode = error.code;
      console.log("error: ", errorCode);
      if (errorCode == 'AccessDeniedException') {
        console.log("in access denied exception if:");
        let fileItem = {
          // eslint-disable-next-line no-undef
          TableName: process.env.TableName,
          Key: {
            'SenderID': SenderID,
          }
        };
        console.log("fileItem: ", fileItem);
        const command = new DeleteCommand(fileItem);
        await docClient.send(command);
        await initiateChat(SenderID, docClient, pageId, displayName, firstname, lastname, IncomMessage);
      }
    }
  }
  else if (results?.Item?.SenderID) {
    console.log("do nothing, send in a choice");
  }
  else {
    await initiateChat(SenderID, docClient, pageId, displayName, firstname, lastname, IncomMessage);

  }
}

async function putNumberFirst(SenderID, docClient) {
  try {
    console.log('Entered in putNumberFirst');
    let params = {
      // eslint-disable-next-line no-undef
      TableName: process.env.TableName,
      Item: {
        'SenderID': SenderID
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
async function initiateChat(SenderID, docClient, pageId, displayName, firstname, lastname, IncomMessage) {
  try {
    await putNumberFirst(SenderID, docClient);
    console.log("INVOKE LAMBDA??????");
    const payload = {
      "Page": pageId,
      "customerName": displayName,
      "firstName": firstname,
      "lastname": lastname,
      "Message": IncomMessage,
      "channel": "FACEBOOK",
      "phoneNumber": SenderID,
      "username": "Facebook",

    };
    const invokeParams = {
      // eslint-disable-next-line no-undef
      FunctionName: process.env.FunctionName,
      InvocationType: "Event",
      Payload: Buffer.from(JSON.stringify(payload))
    };
    console.log({ invokeParams });
    const command = new InvokeCommand(invokeParams);
    const lambdaResponse = await lambda.send(command);
    console.log("LAMBDA TRIGGERED:", lambdaResponse);
  } catch (error) {
    console.log("Error while initiating chat:", error);
    throw error;
  }
}