const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = async (event, context, callback) => {
  console.log("Event params", event.queryStringParameters);
  let conDB;
  let UserId = event?.headers?.userid;
  const InstanceName = event?.headers?.instance;
  const response = rds.response;
  let role = event.queryStringParameters?.role;
  if (!role || !UserId) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", "Invalid payload or header provided.");
  }

  // returns supervisor even if the role is CallCenterManager or Supervisor else it will return Agent
  role = role === 'CallCenterManager' || role === 'Supervisor' ? 'Supervisor' : role;

  let Response = {};
  let date = new Date(Date.now());
  date = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const Email = [];


  try {
    const responseUserAccounts = await getCustomerDetails(InstanceName);
    if (!responseUserAccounts || responseUserAccounts.length == 0) {
      response.statusCode = 400;
      response.body = JSON.stringify({
        message: "Invalid InstanceName"
      });
      callback(null, response);
      return;
    }
    else if (isTrialExpired(date, responseUserAccounts)) {
      response.statusCode = 500;
      response.body = JSON.stringify({
        message: "TRIAL EXPIRED"
      });
      callback(null, response);
      return;
    }
    else {
      Response.Instance = InstanceName;
      Response.InstanceId = CryptoJS.AES.encrypt(responseUserAccounts[0]?.InstanceId, 'awslambda-aes-encryption-key').toString() ?? null;
      Response.CustomerId = CryptoJS.AES.encrypt(responseUserAccounts[0]?.CustomerId, 'awslambda-aes-encryption-key').toString() ?? null;
      UserId = responseUserAccounts[0]?.CustomerId;
      Response.DecryptedUserId = responseUserAccounts[0]?.CustomerId ?? null;
    }

    conDB = await rds.createConnectionwithDB(UserId, false);

    const AzureConfigs = await getAzureConfig(conDB);
    await getCustomerEmails(Email, conDB);

    const query = `SELECT * from Admin_Configurations_V2 where role = ? or role = ?`;
    const reqRole = 'System'
    const result = await rds.getRecordFromRDS(conDB, query, [role, reqRole]);
    //getting EnableEmailTranscript column from Email_Config
    const queryConfig = `SELECT * from Email_Config`;
    const resultConfig = await rds.getRecordFromRDS(conDB, queryConfig, []);
    // ai_generated_code - Email_Config may be empty for newly onboarded customers; avoid resultConfig[0] access on undefined
    const emailConfigRow = Array.isArray(resultConfig) && resultConfig.length > 0 ? resultConfig[0] : null;
    const appConfiguration = result.reduce((acc, cur) => {
      acc = {
        ...acc,
        [cur.configName]: isNaN(Number(cur.value)) ? cur.value : Number(cur.value)
      }
      return acc
    }, {})


    const appSyncKey = await getAppSyncApiKey(UserId);
    if (result.length > 0) {
      Response = {
        ...Response,
        ...appConfiguration,
        appSyncAPIKey: appSyncKey,
        AzureAppId: AzureConfigs.length > 0 ? AzureConfigs[0].AzureAppId : null,
        Emails: Email,
        EnableEmailTranscript: emailConfigRow?.['EnableEmailTranscript'] ?? null,
        EmailCC_BCCEnabled: emailConfigRow?.['EmailCC_BCCEnabled'] ?? null,
        ForwardEmailAddressFreeInput: emailConfigRow?.['ForwardEmailAddressFreeInput'] ?? null,
        EnableEmailForwardingList: emailConfigRow?.['EnableEmailForwardingList'] ?? null,
        EnableEmailSubject: emailConfigRow?.['EnableEmailSubject'] ?? null
      }
    }
    response.statusCode = 200;
  }
  catch (error) {
    console.log("Error in customer instance configuration", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    await rds.endConnection(conDB);
    response.body = JSON.stringify(Response);
    callback(null, response);
  }
};
async function getAzureConfig(con) {
  const azureConfigQuery = 'SELECT AzureAppId FROM Organization WHERE AzureAppId is not null';
  const AzureConfigs = await rds.getRecordFromRDS(con, azureConfigQuery);
  return AzureConfigs;
}

async function getCustomerEmails(Email, con) {
  const OrgEmail = `SELECT OE.UserName FROM Organization_Email OE
                  INNER JOIN Organization O ON O.Id = OE.OrgId
                  WHERE O.EnableOutboundEmail = 1 AND OE.DefaultEmail = CASE WHEN EXISTS (SELECT 1 FROM Organization_Email E 
                  WHERE E.OrgId = OE.OrgId AND E.DefaultEmail = 1) THEN 1 ELSE OE.DefaultEmail END`;
  const email = await rds.getRecordFromRDS(con, OrgEmail);
  if (email.length > 0) {
    for (const item of email) {
      Email.push({
        Email: item.UserName
      });
    }
  }
}

async function getCustomerDetails(InstanceName) {
  const con = await rds.createConnectionwithDB('omningage', false);
  const sql = `SELECT  ExpiryDate,AWSConnectNo AS InstanceId, AWSCustomerID AS CustomerId FROM UserAccounts.OmniCustomerDetails WHERE InstanceName=? || Domain = ?`;
  const fields = [InstanceName ? InstanceName.toLowerCase() : null, InstanceName ? InstanceName.toLowerCase() : null];
  const responseUserAccounts = await rds.getRecordFromRDS(con, sql, fields);
  await rds.endConnection(con);
  return responseUserAccounts;
}

function isTrialExpired(date, responseUserAccounts) {
  let expiryDate = responseUserAccounts[0].ExpiryDate;
  expiryDate = expiryDate != null ? `${expiryDate.getFullYear()}-${expiryDate.getMonth() + 1}-${expiryDate.getDate()}` : null;
  return expiryDate != null && (expiryDate == date || expiryDate < date);
}

const getAppSyncApiKey = async (customerId) => { 
  const secretDataResponse = await rds.getTokenForCrossRoleAccount(customerId, "Agent", 1200, false);
  return secretDataResponse?.SecretData?.AppSyncApiKey || null;
};
