const { ConnectCasesClient, ListCasesForContactCommand } = require("@aws-sdk/client-connectcases");
const rds = require("rds");
exports.handler = async (event,context,callback) => {
  console.log("Event::", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const data = JSON.parse(event.body);
  console.log({data});

  // eslint-disable-next-line prefer-const
  const response = rds.response;
  try {
    const client = await getConnectCasesClient(UserId);
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
    const conDB = await rds.createConnectionwithDB(UserId,true);
    const resultDB = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);
    console.log({resultDB});
    if(resultDB.length > 0 && resultDB[0].value){
      const parts = resultDB[0].value.split('domain/');
      const domainId = parts[parts.length - 1];
      console.log("Domain ID =>", domainId);
      const customerDetails = await getCustomerDetails(UserId);
      if(customerDetails.length > 0){
        data.contactArn = `arn:aws:connect:${customerDetails[0].Region}:${customerDetails[0].AWSAccountNo}:instance/${customerDetails[0].AWSConnectNo}/contact/${data.contactArn}`;
        const params = {
          domainId: domainId,
          contactArn: data.contactArn,
          maxResults: 10,
          nextToken: data.nextToken,
        };
        console.log("Params",JSON.stringify(params));
        const command = new ListCasesForContactCommand(params);
        const itemResponse = await client.send(command);
        console.log({itemResponse});
        if(itemResponse.cases){
          response.statusCode = 200;
          response.body = JSON.stringify(itemResponse.cases);
          console.log("Response:", response);
        }
      }else{
        response.statusCode = 404;
        response.body = JSON.stringify({message: 'Customer Details not found!'});
      }
    }else{
      response.statusCode = 404;
      response.body = JSON.stringify({message: 'Case Domain ARN not found!'});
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

async function getCustomerDetails(userId) {
  let conDB;
  try {
    const customerId = await rds.decrypt(userId);
    const sql = `SELECT Region,AWSAccountNo,AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    conDB = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(conDB, sql, [customerId]);
    await rds.endConnection(conDB);
    return result;
  } catch (error) {
    await rds.endConnection(conDB);
    console.log("Error getting customer Details",error);
  }
}