const { ConnectCasesClient, GetCaseCommand,
  ListFieldsCommand, GetTemplateCommand,
  GetLayoutCommand, BatchGetFieldCommand,
  ListFieldOptionsCommand } = require("@aws-sdk/client-connectcases");
const { CustomerProfilesClient, SearchProfilesCommand } = require("@aws-sdk/client-customer-profiles");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  const data = validateInput(event, callback);
  if (!data) return;

  const response = rds.response;

  try {
    const [client, domainId] = await initializeClientAndDomain(UserId);
    
    if (!domainId) {
      return sendErrorResponse(callback, response, 404, 'Case Domain ARN not found!');
    }

    const caseFields = await getCasesFieldsList(client, domainId);
    
    if (caseFields.length === 0) {
      return sendErrorResponse(callback, response, 204, 'Case fields not found!');
    }

    const caseResp = await fetchCaseData(client, domainId, data, caseFields);
    
    if (caseResp.fields.length === 0) {
      return sendErrorResponse(callback, response, 204, 'Case details not found!');
    }

    const responseBody = await buildCaseResponse(client, domainId, caseResp, data, UserId);
    sendSuccessResponse(callback, response, responseBody);
  } catch (error) {
    console.log("Error while getting case:", { error, UserId, event: event.body });
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify({ error: error.message || "Internal Server Error" });
    callback(null, response);
  }
};

function validateInput(event, callback) {
  const schema = Joi.object().keys({
    caseId: Joi.string().required(),
    nextToken: Joi.string().allow('')
  });
  const data = JSON.parse(event.body);
  const values = schema.validate({ ...data });
  if (values.error) {
    rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
    return null;
  }
  return data;
}

async function initializeClientAndDomain(userId) {
  const client = await getConnectCasesClient(userId);
  const conDB = await rds.createConnectionwithDB(userId, true);
  const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
  const result = await rds.getRecordFromRDS(conDB, query);
  await rds.endConnection(conDB);
  
  const domainId = (result?.length && result[0].value) ? extractDomainId(result[0].value) : null;
  return [client, domainId];
}

async function fetchCaseData(client, domainId, data, caseFields) {
  const params = {
    domainId: domainId,
    caseId: data.caseId,
    fields: caseFields,
    nextToken: data.nextToken
  };
  const command = new GetCaseCommand(params);
  return await client.send(command);
}

async function buildCaseResponse(client, domainId, caseResp, data, userId) {
  const templateDetail = await getTemplateDetail(client, domainId, caseResp.templateId);
  const layoutId = Object.values(templateDetail.layoutConfiguration)[0];
  const fields = await getLayoutDetails(client, layoutId, domainId);
  
  let caseFields = await getBatchFields(client, fields, domainId);
  caseFields = addRequiredFieldsInResponse(caseFields, templateDetail.requiredFields);
  caseFields = await getFieldsOptionsList(client, domainId, caseFields);
  caseFields = embedValuesInFields(caseFields, caseResp.fields);
  caseFields = await getUserAndQueueAttributes(caseFields, userId);
  caseFields = await enrichWithCustomerName(caseFields, userId);
  caseFields = setCaseIdValue(caseFields, data.caseId);

  return {
    fields: caseFields,
    tags: caseResp.tags,
    templateId: caseResp.templateId,
    name: templateDetail.name,
    description: templateDetail.description
  };
}

async function enrichWithCustomerName(caseFields, userId) {
  const profileId = extractProfileId(caseFields);
  
  if (profileId) {
    const customerName = await getCustomerNameFromProfile(profileId, userId);
    if (customerName) {
      caseFields.push({
        fieldId: "customer_name",
        name: "Customer Name",
        type: "Text",
        value: { stringValue: customerName }
      });
    }
  }
  return caseFields;
}

function extractProfileId(caseFields) {
  const customerIdField = caseFields.find(f => f.fieldId === "customer_id");
  if (customerIdField?.value?.stringValue) {
    const match = customerIdField.value.stringValue.match(/profiles\/([a-zA-Z0-9-]+)$/);
    return match ? match[1] : null;
  }
  return null;
}

function setCaseIdValue(caseFields, caseId) {
  caseFields.forEach(field => {
    if (field.fieldId === 'case_id') {
      field.value = { stringValue: caseId };
    }
  });
  return caseFields;
}

function sendErrorResponse(callback, response, statusCode, message) {
  response.statusCode = statusCode;
  response.body = JSON.stringify({ message });
  callback(null, response);
}

function sendSuccessResponse(callback, response, responseBody) {
  response.statusCode = 200;
  response.body = JSON.stringify({ responseBody });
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
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new ConnectCasesClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting ConnectCasesClient", { error, userId });
  }
}

async function getTemplateDetail(client, domainId, templateId) {
  const params = {
    domainId: domainId,
    templateId: templateId
  };
  const command = new GetTemplateCommand(params);
  const templateResp = await client.send(command);
  return templateResp;
}

async function getLayoutDetails(client, layoutId, domainId) {
  const params = {
    domainId: domainId,
    layoutId: layoutId
  };
  const command = new GetLayoutCommand(params);
  const layoutDetails = await client.send(command);
  const topPanelFields = layoutDetails.content.basic.topPanel.sections[0].fieldGroup.fields;
  const moreInfoFields = layoutDetails.content.basic.moreInfo.sections[0].fieldGroup.fields;
  const fieldDetails = moreInfoFields.length > 0 ? topPanelFields.concat(moreInfoFields) : topPanelFields;
  return fieldDetails.map(field => ({ id: field.id }));
}

async function getBatchFields(client, fields, domainId) {
  const defaultFields = [
    {
      "id": "title"
    },
    {
      "id": "status"
    }
  ];
  const templateFields = fields.length ? fields : defaultFields;
  const params = {
    domainId: domainId,
    fields: templateFields
  };
  const command = new BatchGetFieldCommand(params);
  const fieldsResp = await client.send(command);
  return fieldsResp.fields;
}

async function getFieldsOptionsList(client, domainId, caseFields) {
  const fieldIds = caseFields.filter(field => field.type === "SingleSelect").map(field => field.fieldId);

  const promises = fieldIds.map(async fieldId => {
    const params = {
      domainId: domainId,
      fieldId: fieldId
    };
    const command = new ListFieldOptionsCommand(params);
    const response = await client.send(command);
    return { fieldId, options: response.options };
  });
  const responses = await Promise.all(promises);
  responses.forEach(({ fieldId, options }) => {
    caseFields.forEach(field => {
      if (field.fieldId === fieldId) {
        field.options = options;
      }
    });
  });
  return caseFields;
}

async function getCasesFieldsList(client, domainId) {
  const params = {
    domainId: domainId,
    maxResults: 100
  };
  const command = new ListFieldsCommand(params);
  let response = await client.send(command);
  const fieldIdsArray = response.fields.map(field => field.fieldId);
  const fieldsArray = getObjectsArray(fieldIdsArray);
  return fieldsArray;
}
const getObjectsArray = (array) => {
  return array.map(item => ({ id: item }));
}

function extractDomainId(ARN) {
  const regex = /domain\/([0-9a-zA-Z-]{36})/;
  const domainId = ARN.match(regex)?.[1];
  if (domainId) {
    return domainId;
  } else {
    console.log("Domain ID not found in the provided ARN:", ARN);
    throw new Error("Domain ID not found in the provided ARN.");
  }
}

function addRequiredFieldsInResponse(caseFields, requiredFields) {
  const reqFields = requiredFields.map(field => field.fieldId);
  caseFields.forEach(field => {
    if (reqFields.includes(field.fieldId)) {
      field.required = true;
    }
  });
  return caseFields;
}

function embedValuesInFields(caseFields, fields) {
  fields.forEach(field => {
    let matched = false;
    for (const caseField of caseFields) {
      if (caseField.fieldId === field.id) {
        caseField.value = field.value;
        matched = true;
        break;
      }
    }
    if (!matched) {
      caseFields.push({
        fieldId: field.id,
        value: field.value
      });
    }
  });
  caseFields.forEach(field => {
    if (field.hasOwnProperty('fieldArn')) {
      delete field.fieldArn;
    }
  });
  return caseFields;
}

async function getUserAndQueueAttributes(fields, UserId) {
  let agentId, queueId;
  const assignedFields = fields.filter(field => field.name === "Assigned User" || field.name === "Assigned Queue");
  assignedFields.forEach(field => {
    if (field.name === "Assigned User") {
      agentId = extractId(field.value?.stringValue, "agent");
    } else if (field.name === "Assigned Queue") {
      queueId = extractId(field.value?.stringValue, "queue");
    }
  });
  const conDB = await rds.createConnectionwithDB(UserId, true);
  if (agentId) {
    const query = `SELECT FirstName, LastName, UserName FROM  Users WHERE UserId = ?`;
    const result = await rds.getRecordFromRDS(conDB, query, agentId);
    if (result.length > 0) {
      fields.map(field => {
        if (field.name === "Assigned User") {
          field.value.stringValue = agentId;
          field.assignedUser = result[0];
          return field
        }
        return field;
      });
    }
  }
  if (queueId) {
    const query = `SELECT QueueName FROM  Queue_Detail WHERE QueueId = ?`;
    const result = await rds.getRecordFromRDS(conDB, query, queueId);
    if (result.length > 0) {
      fields.map(field => {
        if (field.name === "Assigned Queue") {
          field.value.stringValue = queueId;
          field.assignedQueue = result[0];
          return field
        }
        return field;
      });
    }
  }
  await rds.endConnection(conDB);
  return fields;
}


function extractId(arn, type) {
  const agentIdRegex = /agent\/([a-z0-9-]+)/;
  const queueIdRegex = /queue\/([a-z0-9-]+)/;

  let match;
  if (arn) {
    if (type === 'agent') {
      match = arn.match(agentIdRegex);
    } else if (type === 'queue') {
      match = arn.match(queueIdRegex);
    } else {
      throw new Error('Invalid type specified. Use "agent" or "queue".');
    }
    return match ? match[1] : null
  }
  return null;
}
async function getCustomerProfilesClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      client = new CustomerProfilesClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      client = new CustomerProfilesClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting CustomerProfilesClient", error);
  }
}

async function getCustomerNameFromProfile(profileId, userId) {
  try {
    const client = await getCustomerProfilesClient(userId);
    const conDB = await rds.createConnectionwithDB(userId, true);
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = 'CustomerProfileDomainName'`;
    const result = await rds.getRecordFromRDS(conDB, query, []);
    await rds.endConnection(conDB);

    if (!result[0]?.value) return null;

    const domainName = result[0].value;
    const params = {
      NextToken: "",
      MaxResults: 25,
      DomainName: domainName,
      KeyName: "_profileId",
      Values: [profileId],
      LogicalOperator: "OR",
    };

    const command = new SearchProfilesCommand(params);
    const profiles = await client.send(command);
    if (profiles.Items?.length > 0) {
      const item = profiles.Items[0];
      const first = item.FirstName || "";
      const last = item.LastName || "";
      return (first + " " + last).trim();
    }
  } catch (e) {
    console.log("Error fetching customer profile:", e);
  }
  return null;
}