const { ConnectCasesClient, CreateRelatedItemCommand } = require("rds/node_modules/@aws-sdk/client-connectcases");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Event Body", event.body);
  const UserId = event.headers.userid || event.headers.Userid;
  const agentId = event["requestContext"]["authorizer"]["agentId"];
  const data = JSON.parse(event.body);
  const response = rds.response;

  try {
    const [client, domainId, customerDetails] = await Promise.all([
      getConnectCasesClient(UserId),
      fetchDomainId(UserId),
      getCustomerDetails(UserId)
    ]);
    
    if (!domainId) {
      return sendErrorResponse(callback, response, 404, 'Case Domain ARN not found!');
    }

    if (!customerDetails?.length) {
      return sendErrorResponse(callback, response, 404, 'Customer Details not found!');
    }

    enrichContactArn(data, customerDetails[0]);
    const params = buildRelatedItemParams(domainId, data, customerDetails[0], agentId);
    const result = await createRelatedItemWithRetry(client, params);
    
    response.statusCode = 200;
    response.body = JSON.stringify(result);
    callback(null, response);
  } catch (error) {
    handleError(error, response);
    callback(null, response);
  }
};

async function fetchDomainId(userId) {
  try {
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
    const conDB = await rds.createConnectionwithDB(userId, true);
    const resultDB = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);

    if (resultDB.length > 0 && resultDB[0].value) {
      const parts = resultDB[0].value.split('domain/');
      return parts[parts.length - 1];
    }
    return null;
  } catch (error) {
    console.log("Error fetching domain ID", error);
    throw error;
  }
}

function enrichContactArn(data, customerDetail) {
  if (data.type === 'Contact') {
    const contactId = data.content.contact?.contactArn;
    if (contactId) {
      data.content.contact.contactArn = `arn:aws:connect:${customerDetail.Region}:${customerDetail.AWSAccountNo}:instance/${customerDetail.AWSConnectNo}/contact/${contactId}`;
    }
  }
}

function buildRelatedItemParams(domainId, data, customerDetail, agentId) {
  return {
    domainId: domainId,
    caseId: data.caseId,
    type: data.type,
    content: data.content,
    performedBy: {
      userArn: `arn:aws:connect:${customerDetail.Region}:${customerDetail.AWSAccountNo}:instance/${customerDetail.AWSConnectNo}/agent/${agentId}`,
    },
  };
}

async function createRelatedItemWithRetry(client, params) {
  try {
    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
      try {
        const command = new CreateRelatedItemCommand(params);
        return await client.send(command);
      } catch (error) {
        if (error.name === "TooManyRequestsException" && attempt < maxRetries - 1) {
          const delay = Math.pow(2, attempt) * 1000;
          await new Promise(resolve => setTimeout(resolve, delay));
          attempt++;
        } else {
          throw error;
        }
      }
    }
  } catch (error) {
    console.log("Error creating related item", error, params);
    throw error;
  }
}

function handleError(error, response) {
  console.log("Error in create related items", error);
  if (error.name === "ServiceQuotaExceededException") {
    response.statusCode = 402;
    response.body = JSON.stringify({ message: 'The service quota of Related items for case has been exceeded' });
  } else {
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({ error: error.message || "Internal Server Error" });
  }
}

function sendErrorResponse(callback, response, statusCode, message) {
  response.statusCode = statusCode;
  response.body = JSON.stringify({ message });
  callback(null, response);
}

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
      console.log('No cross role account found');
      client = new ConnectCasesClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting ConnectCasesClient", error);
    throw error;
  }
}

async function getCustomerDetails(userId) {
  let conDB;
  try {
    const customerId = await rds.decrypt(userId);
    const sql = `SELECT Region, AWSAccountNo, AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    conDB = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(conDB, sql, [customerId]);
    await rds.endConnection(conDB);
    return result;
  } catch (error) {
    if(conDB) await rds.endConnection(conDB);
    console.log("Error getting customer Details", error);
    throw error;
  }
}