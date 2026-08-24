const { 
  ConnectCasesClient,
  DeleteRelatedItemCommand
} = require("@aws-sdk/client-connectcases");

const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {

  const UserId = event.headers.userid || event.headers.Userid;

  const schema = Joi.object().keys({
    caseId: Joi.string().required(),
    relatedItemId: Joi.string().required()
  });

  const data = JSON.parse(event.body);
  const values = schema.validate({ ...data });
  if (values.error) {
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.UNPROCESSABLE_422,
      "Invalid payload or header provided.",
      values.error.details
    );
  }

  const response = rds.response;

  try {
    const client = await getConnectCasesClient(UserId);
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const query = `SELECT * FROM Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
    const result = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);

    if (!result?.length || !result[0].value) {
      response.statusCode = 404;
      response.body = JSON.stringify({ message: "Case Domain ARN not found!" });
      return callback(null, response);
    }

    const domainId = extractDomainId(result[0].value);

    const params = {
      domainId: domainId,
      caseId: data.caseId,
      relatedItemId: data.relatedItemId
    };

    const command = new DeleteRelatedItemCommand(params);

    await client.send(command);
    response.statusCode = 200;
    response.body = JSON.stringify({
      message: "Related item deleted successfully.",
      deleted: {
        caseId: data.caseId,
        relatedItemId: data.relatedItemId
      }
    });
    return callback(null, response);

  } catch (error) {
    console.log("Error while deleting related item:", { error, UserId, event: event.body });
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify({
      error: error.message || "Internal Server Error"
    });
    return callback(null, response);
  }
};

async function getConnectCasesClient(userId) {
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);

    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      return new ConnectCasesClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken
        }
      });
    }

    console.log("NO CROSS ROLE ACCOUNT FOUND");
    return new ConnectCasesClient({ region: stsResponse?.Region });

  } catch (error) {
    console.log("Error while getting ConnectCasesClient", { error, userId });
  }
}

function extractDomainId(ARN) {
  const regex = /domain\/([0-9a-zA-Z-]{36})/;
  const domainId = ARN.match(regex)?.[1];

  if (!domainId) {
    console.log("Domain ID not found in ARN:", ARN);
    throw new Error("Domain ID not found in the provided ARN.");
  }

  return domainId;
}
