const { ConnectClient, SearchEmailAddressesCommand } = require("@aws-sdk/client-connect");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Event Params:", { headers: event.headers, queryParams: event.queryStringParameters });
  try {
    // Validate event params 
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      instanceid: Joi.string().required(),
      nextToken: Joi.string().optional().default(null),
    }).unknown(true);
    const eventPayload = {
      ...event.headers,
      nextToken: event.queryStringParameters?.nextToken
    };
    const { error, value } = schema.validate({ ...eventPayload });
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid headers or payload provided.",
        error.details
      );
    }
    const connectClient = await getConnectClient(value.userid);
    const instanceId = rds.decrypt(value.instanceid);
    const params = {
      InstanceId: instanceId,
      MaxResults: Number("100"),
    };
    if (value.nextToken) {
      params.NextToken = value.nextToken;
    }
    const command = new SearchEmailAddressesCommand(params);
    const emailAddresses = await connectClient.send(command);
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Connect Email addresses fetched successfully!",
      emailAddresses
    );
  } catch (error) {
    console.log("Error getting connect emails list:", { error, event });
    const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
      message: "Internal Server Error.",
      statusCode: rds.apiResponseCodes.SERVER_ERROR_500
    };
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      statusCode,
      message,
      error
    );
  }
};

const getConnectClient = async (userId) => {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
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
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new ConnectClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error getting Connect Client", { error, userId });
    throw error;
  }
};