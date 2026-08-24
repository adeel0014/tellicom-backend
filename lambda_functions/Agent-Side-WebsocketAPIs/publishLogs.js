const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand } = require("@aws-sdk/lib-dynamodb");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  // TODO implement
  console.log({ event: JSON.stringify(event) });
  let response = rds.response;
  try {
    const body = JSON.parse(event.body);
    const userId = body.userid; // this is basically the omni customer id but not the agent id
    const data = body.data;
    console.log({ data });
    let docClient;

    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      const baseClient = new DynamoDBClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.accessKeyId,
          secretAccessKey: stsResp.secretAccessKey,
          sessionToken: stsResp.sessionToken
        }
      });
      docClient = DynamoDBDocumentClient.from(baseClient);
      console.log({ docClient });
    } else {
      console.log("NO CROSS ROLE ACCOUNT FOUND");
      const baseClient = new DynamoDBClient();
      docClient = DynamoDBDocumentClient.from(baseClient);
      console.log({ docClient });
    }

    const params = {
      TableName: process.env.TableName,
      Item: {
        agentId: data.agentId,
        data: data.data,
        logMessage: data.logMessage,
        timeStamp: data.timeStamp,
      },
    };
    const command = new PutCommand(params);
    const putText = await docClient.send(command);
    console.log({ putText });
    response.statusCode = 200;
    response.body = JSON.stringify({ status: 200, message: "Data has been added successfully" });
  } catch (error) {
    console.log("ERROR IN CATCH", JSON.stringify(error));
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    console.log("RESPONSE IN CATCH", response);
    callback(null, response);
  } finally {
    callback(null, response);
  }
};
