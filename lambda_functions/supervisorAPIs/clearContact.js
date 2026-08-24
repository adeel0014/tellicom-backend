const { ConnectClient, DismissUserContactCommand } = require("@aws-sdk/client-connect");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let client;

exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      instanceid: Joi.string().required(),
      agentId: Joi.string().required(),
      contactId: Joi.string().required()
    }).unknown(true);
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...requestBody, ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }
    const instanceId = rds.decrypt(value.instanceid);
    client = await createConnectClient(value.userid);
    const params = {
      UserId: value.agentId,
      InstanceId: instanceId,
      ContactId: value.contactId
    };
    const command = new DismissUserContactCommand(params);
    const result = await client.send(command);
    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Contact has been Cleared!", result);
  } catch (error) {
    console.log("Error while crearing contact:", { error, event: event.body });
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.", error);
  }
};

const createConnectClient = async (userId) => {
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    if (stsResponse?.stsResp) {
      const { stsResp, Region } = stsResponse;
      return new ConnectClient({
        region: Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    }
    console.log("No cross account role found!");
    return new ConnectClient({ region: stsResponse?.Region });
  } catch (error) {
    console.error("Error creating connect client:", { error, userId });
    throw error;
  }
};