const { ConnectClient, DescribeContactCommand } = require("@aws-sdk/client-connect");
const CryptoJS = require("rds/node_modules/crypto-js");
const rds = require("rds");
exports.handler = async (event,context,callback) => {
  console.log({ event });
  const UserId = event.headers.userid || event.headers.Userid;
  const data = JSON.parse(event.body);
  console.log({ data });
  let InstanceId = event.headers.instanceid;
  InstanceId = CryptoJS.AES.decrypt(InstanceId, 'awslambda-aes-encryption-key');
  InstanceId = InstanceId.toString(CryptoJS.enc.Utf8);
  const apiResponse = rds.response;
  const contactIds= data.map(arn => arn.split('/').pop());
  let contactDetails = [];
  try {
    const Client = await getConnectClient(UserId);
    for (const contactId of contactIds){
      const params = {
        InstanceId: InstanceId,
        ContactId: contactId
      };
      const command = new DescribeContactCommand(params);
      const response = await Client.send(command);
      contactDetails.push(response.Contact);
      console.log({contactDetails});
    }
    contactDetails = await addAgentNames(contactDetails, UserId);
    apiResponse.statusCode = 200;
    apiResponse.body = JSON.stringify(contactDetails);
    console.log("Response:", apiResponse);
    callback(null, apiResponse);
  } catch (error) {
    console.log("In Catch",error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({error: error.message || "Internal Server Error"});
    callback(null, apiResponse);
  }
};

async function getConnectClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({stsResponse});
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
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
    console.log("Error while getting ConnectCasesClient", error);
  }
}

async function addAgentNames(contactDetails, UserId) {
  let userIds = [...new Set(contactDetails.map(contactDetail => contactDetail.AgentInfo?.Id))];
  userIds = userIds.filter(id => id !== undefined);
  if(userIds.length > 0){
    const sql = `SELECT UserId, FirstName, LastName FROM Users WHERE UserId IN (?)`;
    const conDB = await rds.createConnectionwithDB(UserId,true);
    const resultDB = await rds.getRecordFromRDS(conDB, sql, [userIds]);
    await rds.endConnection(conDB);
    console.log({resultDB});
    if (resultDB.length > 0) {
      const userMap = resultDB.reduce((map, user) => {
        map[user.UserId] = `${user.FirstName} ${user.LastName}`;
        return map;
      }, {});
      contactDetails = contactDetails.map(contactDetail => {
        if (userMap[contactDetail.AgentInfo?.Id]) {
          contactDetail.AgentInfo.userName = userMap[contactDetail.AgentInfo.Id];
        }
        return contactDetail;
      });
    }
    console.log("Updated ContactDetails:", contactDetails);
    return contactDetails;
  }
  return contactDetails;
}
