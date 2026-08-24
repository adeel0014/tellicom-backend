const { ConnectCasesClient, SearchCasesCommand } = require("@aws-sdk/client-connectcases");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

const validateRequest = (data, schema) => {
  return schema.validate({...data});
};

const getDomainIdFromARN = (arn) => {
  const parts = arn.split('domain/');
  return parts[parts.length - 1];
};

const buildSearchParams = (domainId, data, customerDetails) => {
  const params = {
    domainId: domainId,
    maxResults: 50,
    nextToken: data.nextToken,
    searchTerm: data.searchTerm,
    fields:[
      { id: "status" },
      { id: "reference_number" },
      { id: "title" },
      { id: "assigned_queue" },
      { id: "assigned_user" },
      { id: "created_datetime" },
      { id: "last_updated_datetime" },
      { id: "customer_id" }
    ],
    sorts: [
      {
        fieldId: "last_updated_datetime",
        sortOrder: "Desc",
      }
    ],
  };
  if(data.filter !== ""){
    params.filter = convertAgentIdToArn(data.filter, customerDetails);
  }
  return params;
};

const getDomainARN = async (UserId) => {
  const conDB = await rds.createConnectionwithDB(UserId, true);
  const query = `SELECT * FROM Admin_Configurations_V2 WHERE configName = 'CasesDomainARN'`;
  const result = await rds.getRecordFromRDS(conDB, query);
  await rds.endConnection(conDB);
  console.log({result});
  return result;
};

const searchCases = async (client, params) => {
  console.log("Params", JSON.stringify(params));
  const command = new SearchCasesCommand(params);
  const casesResp = await client.send(command);
  console.log("Cases:", casesResp);
  return casesResp;
};

const buildSuccessResponse = async (casesResp, UserId) => {
  const responseBody = {};
  const cases = await getAgentAndQueueNames(casesResp.cases, UserId);
  responseBody.cases = cases;
  if(casesResp.nextToken){
    responseBody.nextToken = casesResp.nextToken;
  }
  console.log("Response::", JSON.stringify(responseBody));
  return responseBody;
};

const processCasesSearch = async (UserId, data, client, customerDetails) => {
  const region = customerDetails[0].Region;
  const awsAccountNo = customerDetails[0].AWSAccountNo;
  console.log(region, awsAccountNo);
  
  const result = await getDomainARN(UserId);
  
  if(!result.length || !result[0].value){
    return { statusCode: 404, body: {message: 'Cases Domain ARN not found!'} };
  }
  
  const domainId = getDomainIdFromARN(result[0].value);
  console.log("Domain ID =>", domainId);
  
  const params = buildSearchParams(domainId, data, customerDetails);
  const casesResp = await searchCases(client, params);
  
  if(casesResp.cases.length === 0){
    return { statusCode: 204, body: {message: 'No cases found!'} };
  }
  
  const responseBody = await buildSuccessResponse(casesResp, UserId);
  return { statusCode: 200, body: {responseBody} };
};

exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const schema = getSchemaObject();
  const data = JSON.parse(event.body);
  console.log({data});
  
  const values = validateRequest(data, schema);
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }
  
  const response = rds.response;
  
  try {
    const client = await getConnectCasesClient(UserId);
    const customerDetails = await getCustomerDetails(UserId);
    
    if(!customerDetails || customerDetails.length === 0){
      response.statusCode = 404;
      response.body = JSON.stringify({message: 'Customer details not found!'});
      return callback(null, response);
    
    }
    
    const result = await processCasesSearch(UserId, data, client, customerDetails);
    response.statusCode = result.statusCode;
    response.body = JSON.stringify(result.body);
    callback(null, response);
  } catch (error) {
    console.log("In Catch", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({error: error.message || "Internal Server Error"});
    callback(null, response);
  }
};

async function getCustomerDetails(userId) {
  let conDB;
  try {
    const customerId = await rds.decrypt(userId);
    conDB = await rds.createConnectionwithDB("omningage", false);
    const sql = `SELECT Region,AWSAccountNo,AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    const result = await rds.getRecordFromRDS(conDB, sql, [customerId]);
    console.log("Customer Details:",result);
    await rds.endConnection(conDB);
    return result;
  } catch (error) {
    await rds.endConnection(conDB);
    console.log("Error getting customer Details",error);
  }
}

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

async function getAgentAndQueueNames(cases,UserId) {
  console.log("CasesList:::::",cases);
  const agentIds = new Set();
  const queueIds = new Set();

  cases.forEach(caseItem => {
    caseItem.fields.forEach(field => {
      if (field.id === 'assigned_user') {
        const agentId = field.value.stringValue.split('/').pop();
        console.log("Extracted AgentId>>>>>>>>",agentId);
        agentIds.add(agentId);
      }
      if (field.id === 'assigned_queue') {
        const queueId = field.value.stringValue.split('/').pop();
        console.log("Extracted QueueId>>>>>>>>",queueId);
        queueIds.add(queueId);
      }
    });
  });
  console.log("AgentIds>>>>",agentIds, "QueueIds>>>>>>",queueIds);
  let agentMap,queueMap;
  if(agentIds.size > 0){
    agentMap = await getAgentsName([...agentIds],UserId);
    console.log("AgentIds Map>>>>>>>>",agentMap);
  }
  if(queueIds.size > 0){
    queueMap = await getQueuesName([...queueIds],UserId);
    console.log("QueueIds Map>>>>>>>",queueMap);
  }

  cases.forEach(caseItem => {
    caseItem.fields.forEach(field => {
      if (field.id === 'assigned_user') {
        const agentId = field.value.stringValue.split('/').pop();
        field.assignedUser = agentMap[agentId];
      }
      if (field.id === 'assigned_queue') {
        const queueId = field.value.stringValue.split('/').pop();
        field.assignedQueue = queueMap[queueId];
      }
    });
  });
  console.log("Updated cases list>>>>>>>>",cases);
  return cases;
}

async function getAgentsName(Ids,UserId) {
  const sql = `SELECT UserId, FirstName, LastName, UserName FROM  Users WHERE UserId IN (?)`;
  const conDB = await rds.createConnectionwithDB(UserId,true);
  const result = await rds.getRecordFromRDS(conDB, sql,[Ids]);
  await rds.endConnection(conDB);
  console.log("Agent's Names>>>>>>>>",result);
  return result.reduce((map, item) => {
    map[item.UserId] = item;
    return map;
  }, {});
}

async function getQueuesName(Ids,UserId) {
  const sql = `SELECT QueueId, QueueName FROM  Queue_Detail WHERE QueueId IN (?)`;
  const conDB = await rds.createConnectionwithDB(UserId,true);
  const result = await rds.getRecordFromRDS(conDB, sql,[Ids]);
  await rds.endConnection(conDB);
  console.log("Queue's Names>>>>>>>>",result);
  return result.reduce((map, item) => {
    map[item.QueueId] = item;
    return map;
  }, {});
}

function getSchemaObject() {
  const schema = Joi.object().keys({
    nextToken: Joi.string().allow(''),
    searchTerm: Joi.string().allow(''),
    filter: Joi.alternatives().try(
      Joi.string().allow(''),
      Joi.object({
        andAll: Joi.array().items(
          Joi.object({
            orAll: Joi.array().items(
              Joi.object({
                field:Joi.object({
                  equalTo:Joi.object({
                    id:Joi.string().required(),
                    value: Joi.object({
                      stringValue: Joi.string().required()
                    }).required()
                  }).optional(),
                  greaterThanOrEqualTo:Joi.object({
                    id:Joi.string().required(),
                    value: Joi.object({
                      stringValue: Joi.string().required()
                    }).required()
                  }).optional(),
                  lessThanOrEqualTo:Joi.object({
                    id:Joi.string().required(),
                    value: Joi.object({
                      stringValue: Joi.string().required()
                    }).required()
                  }).optional(),
                }).required()
              })
            ).required()
          })
        ).required()
      })
    )
  });
  return schema;
}

function convertAgentIdToArn(filterObj,customerDetails) {
  filterObj.andAll.forEach((andItem) => {
    if (andItem.orAll) {
      andItem.orAll.forEach((orItem) => {
        if (orItem?.field?.equalTo?.id === "assigned_user") {
          const agentId = orItem.field.equalTo.value.stringValue;
          const agentArn = `arn:aws:connect:${customerDetails[0].Region}:${customerDetails[0].AWSAccountNo}:instance/${customerDetails[0].AWSConnectNo}/agent/${agentId}`
          orItem.field.equalTo.value.stringValue = agentArn;
          console.log("Updated ARN:", agentArn);
        }
      });
    }
  });
  console.log(JSON.stringify(filterObj));
  return filterObj;
}
