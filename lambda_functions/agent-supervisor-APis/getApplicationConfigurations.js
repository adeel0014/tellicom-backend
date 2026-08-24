const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;

  let UserId = event?.headers?.userid;
  let InstanceName = event?.headers?.instance;
  let response = rds.response;


  const Response = {};
  let date = new Date(Date.now());
  date = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  let con = await rds.createConnectionwithDB('omningage', false);
  let sql = `SELECT  ExpiryDate,AWSConnectNo AS InstanceId, AWSCustomerID AS CustomerId FROM UserAccounts.OmniCustomerDetails WHERE InstanceName=? || Domain = ?`;

  let fields = [InstanceName ? InstanceName.toLowerCase() : null, InstanceName ? InstanceName.toLowerCase() : null];
  try {

    let responseUserAccounts = await rds.getRecordFromRDS(con, sql, fields);
    if (responseUserAccounts.length > 0) {
      await rds.endConnection(con);
      let expiryDate = responseUserAccounts[0].ExpiryDate;
      expiryDate = expiryDate != null ? `${expiryDate.getFullYear()}-${expiryDate.getMonth() + 1}-${expiryDate.getDate()}` : null;
      if (expiryDate != null && (expiryDate == date || expiryDate < date)) {
        response.statusCode = 500;
        response.body = JSON.stringify({
          message: "TRIAL EXPIRED"
        });
        callback(null, response);
      }
      Response.Instance = InstanceName;
      Response.InstanceId = CryptoJS.AES.encrypt(responseUserAccounts[0].InstanceId, 'awslambda-aes-encryption-key').toString();
      Response.CustomerId = CryptoJS.AES.encrypt(responseUserAccounts[0].CustomerId, 'awslambda-aes-encryption-key').toString();
      UserId = responseUserAccounts[0].CustomerId;
    }
    else {
      await rds.endConnection(con);
      response.statusCode = 400;
      response.body = JSON.stringify({
        message: "Invalid InstanceName"
      });
      callback(null, response);
    }


    con = await rds.createConnectionwithDB(UserId, false);
    sql = `SELECT configName,value  FROM Admin_Configurations_V2 WHERE configName IN ('CCPURL', 'Ringer', 'SamlIntegration', 'RegionforChat');`;
    let OrgEmail = `SELECT OE.UserName FROM Organization_Email OE
                  INNER JOIN Organization O ON O.Id = OE.OrgId
                  WHERE O.EnableOutboundEmail = 1 AND OE.DefaultEmail = CASE WHEN EXISTS (SELECT 1 FROM Organization_Email E 
                  WHERE E.OrgId = OE.OrgId AND E.DefaultEmail = 1) THEN 1 ELSE OE.DefaultEmail END`;
    let azureConfigQuery = 'SELECT AzureAppId FROM Organization WHERE AzureAppId is not null';
    let AzureConfigs;
    AzureConfigs = await rds.getRecordFromRDS(con, azureConfigQuery);
    await rds.getRecordFromRDS(con, OrgEmail);


    let result = await rds.getRecordFromRDS(con, sql, []);
    if (result.length > 0) {

      // Create a mapping of configName to value
      const configMap = result.reduce((result, item) => {
        result[item.configName] = item.value;
        return result;
      }, {});

      Response["CCPURL"] = configMap.CCPURL;
      Response["AzureAppId"] = AzureConfigs.length > 0 ? AzureConfigs[0].AzureAppId : null;
      Response["AzureADAccessLink"] = configMap.SamlIntegration;
      Response["RegionforChat"] = configMap.RegionforChat;
      Response["Ringer"] = configMap.Ringer;
    }
    response.statusCode = 200;
  }
  catch (error) {
    console.log("Error while getting application configs:", { error, UserId, InstanceName });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    await rds.endConnection(con);
    response.body = JSON.stringify(Response);
    callback(null, response);
  }
};
