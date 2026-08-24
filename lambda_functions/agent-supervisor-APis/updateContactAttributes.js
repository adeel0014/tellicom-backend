const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
const { ConnectClient, UpdateContactAttributesCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts")
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Event", event.body);
  let UserId = event.headers.userid || event.headers.Userid;
  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  UserId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  const response = rds.response;

  try {
    const body = JSON.parse(event["body"]);
    const originalContactId = body["originalContactId"];
    const contactId = body["ContactId"];
    const attributes = body["attributes"];
    const { InstanceId, client } = await stsImplementation(UserId);
    await updateContactAttributeImplementation(body, contactId, originalContactId, attributes, InstanceId, client);
    response.statusCode = 200;
    response.body = JSON.stringify({ message: "Attributes Updated Successfully" });
  }
  catch (error) {
    console.log("Error while updating Contact Attributes:", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
  }
  finally {
    callback(null, response);
  }
};
async function updateContactAttributeImplementation(body, ContactId, originalContactId, attributes, InstanceId, client) {
  if (originalContactId && originalContactId != ContactId) {
    ContactId = originalContactId;
  }
  console.log("contactid", ContactId);
  let attr = {};
  let params;
  if (body.attributes[0].agent_name) {
    params = {
      Attributes: body.attributes[0],
      InitialContactId: ContactId,
      InstanceId: InstanceId,
    };
  } else {
    attributes.forEach((value) => {
      // If value is an object with key-value pairs, merge it
      if (typeof value === "object" && !Array.isArray(value)) {
        Object.assign(attr, value);
      }
    });
    params = {
      Attributes: attr,
      InitialContactId: ContactId,
      InstanceId: InstanceId,
    };
  }
  const command = new UpdateContactAttributesCommand(params);
  await client.send(command);
}
async function stsImplementation(UserId) {

  const sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
  const con = await rds.createConnectionwithDB('omningage', false);
  const result = await rds.getRecordFromRDS(con, sql_query, [UserId]);
  await rds.endConnection(con);
  const { CrossAccountRole, Region, AWSConnectNo: InstanceId } = result[0] || {};
  let client;

  if (CrossAccountRole) {
    let stsParams = {
      RoleArn: CrossAccountRole,
      DurationSeconds: 3600,
      RoleSessionName: "cross-account-lambda-session", // any string
    };
    console.log({ stsParams });
    let stsCommand = new AssumeRoleCommand(stsParams);
    const stsResp = await stsClient.send(stsCommand);
    console.log({ stsResp });
    client = new ConnectClient({
      region: Region,
      credentials: {
        accessKeyId: stsResp.Credentials.AccessKeyId,
        secretAccessKey: stsResp.Credentials.SecretAccessKey,
        sessionToken: stsResp.Credentials.SessionToken,
      }
    });
  }
  else {
    client = new ConnectClient({ region: Region });
  }
  return { InstanceId, client };
}