const { ConnectCasesClient,ListFieldOptionsCommand} = require("@aws-sdk/client-connectcases");
const rds = require("rds");

exports.handler = async (event,context,callback) => {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;

  const response = rds.response;
  try {
    const client = await getConnectCasesClient(UserId);
    const conDB = await rds.createConnectionwithDB(UserId,true);
    const query = `SELECT * FROM Admin_Configurations_V2 WHERE configName = 'CasesDomainARN'`;
    const result = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);
    console.log({result});
    if(result.length > 0 && result[0].value){
      const parts = result[0].value.split('domain/');
      const domainId = parts[parts.length - 1];
      console.log("Domain ID =>", domainId);
      const params = {
        domainId: domainId,
        fieldId: "status"
      };
      const command = new ListFieldOptionsCommand(params);
      const caseStatus = await client.send(command);
      console.log("Case Status::::",caseStatus);
      response.statusCode = 200;
      response.body = JSON.stringify({caseStatus});
    }else{
      response.statusCode = 404;
      response.body = JSON.stringify({message: 'Cases ARN not found!'});
    }
    callback(null,response);
  } catch (error) {
    console.log("In Catch",error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({error: error.message || "Internal Server Error"});
    callback(null, response);
  }
};

async function getConnectCasesClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({stsResponse});
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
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
    console.log("Error while getting ConnectCasesClient", error);
  }
}