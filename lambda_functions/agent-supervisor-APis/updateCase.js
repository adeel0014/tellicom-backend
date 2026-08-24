const { ConnectCasesClient, UpdateCaseCommand } = require("@aws-sdk/client-connectcases");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event,context,callback) => {
  console.log("Event Body", event.body);
  const UserId = event.headers.userid || event.headers.Userid;
  const agentId = event["requestContext"]["authorizer"]["agentId"];
  const schema = Joi.object().keys({
    caseId: Joi.string().required(),
    fields: Joi.array().items(
      Joi.object().keys({
        id: Joi.string().required(),
        value: Joi.alternatives().try(
          Joi.string(),  
          Joi.number(),  
          Joi.boolean(),
          Joi.object().allow(null),
        ).required()
      })
    ).required()
  });
  const caseId = event.pathParameters.caseId;
  const data = JSON.parse(event.body);
  data.caseId = caseId;
    const values = schema.validate({...data});
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }
  let caseFields = data.fields;
  // eslint-disable-next-line prefer-const
  const response = rds.response;
  try {
    const client = await getConnectCasesClient(UserId);
    const customerDetails = await getCustomerDetails(UserId);
    if(customerDetails.length > 0){
      caseFields =addUserAndQueueARN(caseFields, customerDetails);
      const region = customerDetails[0].Region;
      const awsAccountNo = customerDetails[0].AWSAccountNo;
      const instanceId = customerDetails[0].AWSConnectNo;
      const conDB = await rds.createConnectionwithDB(UserId,true);
      const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
      const result = await rds.getRecordFromRDS(conDB, query);
      await rds.endConnection(conDB);
      const userArn = `arn:aws:connect:${region}:${awsAccountNo}:instance/${instanceId}/agent/${agentId}`
      if(result.length > 0 && result[0].value){
        const domainId = extractDomainId(result[0].value);
        const params = {
          domainId: domainId,
          caseId: caseId,
          fields: caseFields,
          performedBy: {
            userArn: userArn
          }
        };
        const command = new UpdateCaseCommand(params);
        const caseResp = await client.send(command);
        if(caseResp){
          response.statusCode = 200;
          response.body = JSON.stringify({caseResp});
        } 
      }else{
        response.statusCode = 404;
        response.body = JSON.stringify({message: 'Case Domain ARN not found!'});
      }
    }else{
      response.statusCode = 404;
      response.body = JSON.stringify({message: 'Customer details not found!'});
    }  
  } catch (error) {
    console.log("Error to update case",error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({error: error.message || "Internal Server Error"});
    callback(null, response);
  }
  callback(null,response);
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
      console.log('No cross role account found');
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
    conDB = await rds.createConnectionwithDB("omningage", false);
    const sql = `SELECT Region,AWSAccountNo,AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    const result = await rds.getRecordFromRDS(conDB, sql, [customerId]);
    await rds.endConnection(conDB);
    return result;
  } catch (error) {
    await rds.endConnection(conDB);
    console.log("Error getting customer Details",error);
  }
}

function extractDomainId(ARN) {
  const regex = /domain\/([0-9a-zA-Z-]{36})/;
  const domainId = ARN.match(regex)?.[1];
  if (domainId) {
    return domainId;
  } else {
    throw new Error("ID not found in the provided ARN.");
  }
}

function addUserAndQueueARN(fields, customerDetails) {
  for (const field of fields) {
    const id = field.value?.stringValue;
    let updatedString;
    if (field.id === "assigned_user") {
      updatedString = `arn:aws:connect:${customerDetails[0].Region}:${customerDetails[0].AWSAccountNo}:instance/${customerDetails[0].AWSConnectNo}/agent/${id}`;
    } else if (field.id === "assigned_queue") {
      updatedString = `arn:aws:connect:${customerDetails[0].Region}:${customerDetails[0].AWSAccountNo}:instance/${customerDetails[0].AWSConnectNo}/queue/${id}`;
    } else {
      updatedString = id;
    }
    field.value.stringValue = updatedString;
  };
  return fields;
}
