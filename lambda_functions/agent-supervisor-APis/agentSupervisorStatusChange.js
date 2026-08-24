const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const { ConnectClient, PutUserStatusCommand } = require("@aws-sdk/client-connect");

exports.handler = async function(event, context, callback) {
  console.log("Event Body:", event.body);
  const response = rds.response;
  try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const schema = Joi.object().keys({
      userid: Joi.string().required(), // this is basically the omni customer id but not the agent id
      agentStatusId: Joi.string().required(),
      instanceId: Joi.string().required(),
      username: Joi.string().required(),
      userId: Joi.string().required() // this is agentId
    }).unknown(true);
    const { error, value } = schema.validate({...body, ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
  let client;
  const stsResponse = await rds.getTokenForCrossRoleAccount(value.userid);
  if (stsResponse?.stsResp) {
    const { stsResp } = stsResponse;
    client = new ConnectClient({
      region: stsResponse.Region,
      credentials: {
        accessKeyId: stsResp.Credentials.AccessKeyId,
        secretAccessKey: stsResp.Credentials.SecretAccessKey,
        sessionToken: stsResp.Credentials.SessionToken,
      },
    });
  } else {
    client = new ConnectClient({ region: stsResponse?.Region });
  }
  const connectInstanceId = stsResponse.SecretData.ConnectInstanceId;
    const params = {
      AgentStatusId: value.agentStatusId,
      InstanceId: connectInstanceId,
      UserId: value.userId //this is agentId
    };
    const command = new PutUserStatusCommand(params);
    await client.send(command);
    response.statusCode = 200;
    response.body = JSON.stringify({ message: "Agent Status Changed" });
    callback(null, response);
  } catch (error) {
    console.log("Error in agent status change", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};