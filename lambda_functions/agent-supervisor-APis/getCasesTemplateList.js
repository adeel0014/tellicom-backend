const { ConnectCasesClient, ListTemplatesCommand } = require("@aws-sdk/client-connectcases");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  console.log("UserId:", UserId);
  // eslint-disable-next-line prefer-const
  const response = rds.response;
  const responseBody = {};
  try {
    const client = await getConnectCasesClient(UserId);
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = 'CasesDomainARN'`;
    const result = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);
    if (result.length > 0 && result[0].value) {
      const domainId = extractDomainId(result[0].value);
      const params = {
        domainId: domainId,
        maxResults: 100,
        status: [
          "Active",
        ],
      };
      const command = new ListTemplatesCommand(params);
      const templatesResp = await client.send(command);
      if (templatesResp.templates.length > 0) {
        templatesResp.templates.forEach(template => {
          delete template.arn;
          delete template.templateArn;
        });
        responseBody.templates = templatesResp.templates;
        response.statusCode = 200;
        response.body = JSON.stringify({ responseBody });
      } else {
        response.statusCode = 204;
        response.body = JSON.stringify({ message: 'No Templates found!' });
      }
    } else {
      response.statusCode = 404;
      response.body = JSON.stringify({ message: 'Case Domain ARN not found!' });
    }
    callback(null, response);
  } catch (error) {
    console.log("Error getting cases templates list:", { error });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({ error: error.message || "Internal Server Error" });
    callback(null, response);
  }
};

async function getConnectCasesClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      client = new ConnectCasesClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new ConnectCasesClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error getting Connect Cases Client", { error, userId });
  }
}

function extractDomainId(ARN) {
  const regex = /domain\/([0-9a-zA-Z-]{36})/;
  const domainId = ARN.match(regex)?.[1];
  if (domainId) {
    return domainId;
  } else {
    console.log("Domain ID not found in the provided ARN:", ARN)
    throw new Error("Domain ID not found in the provided ARN!");
  }
}
