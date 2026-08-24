const { ConnectCasesClient, SearchRelatedItemsCommand, GetCaseCommand,
  ListFieldsCommand, GetTemplateCommand,
  GetLayoutCommand, BatchGetFieldCommand,
  ListFieldOptionsCommand } = require("@aws-sdk/client-connectcases");
  const rds = require("rds");
exports.handler = async (event,context,callback) => {
  console.log("Event", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const data = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
  console.log({data});

  const response = rds.response;
  try {
    const searchResult = await executeSearchRelatedItems(UserId, data);
    Object.assign(response, searchResult);
    callback(null, response);
  } catch (error) {
    console.log("Error while processing search related items:", error, data);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({error: error.message || "Internal Server Error"});
    callback(null, response);
  }
};

async function executeSearchRelatedItems(UserId, data) {
  const [client, domainId, customerDetails] = await Promise.all([
    getConnectCasesClient(UserId),
    fetchDomainId(UserId),
    getCustomerDetails(UserId)
  ]);
  
  if (!domainId) {
    return { statusCode: 404, body: JSON.stringify({message: 'Case Domain ARN not found!'}) };
  }
  
  console.log("Domain ID =>", domainId);
  const params = buildSearchParams(data, domainId, customerDetails?.[0]);
  const itemResponse = await searchWithRetry(client, params);
  
  console.log("itemResponse", JSON.stringify(itemResponse));
  if (!itemResponse.relatedItems) {
    return { statusCode: 200, body: JSON.stringify(itemResponse) };
  }
  
  itemResponse.relatedItems = await getAgentNames(itemResponse.relatedItems, UserId);
  await enrichConnectCaseItems(itemResponse.relatedItems, client, domainId, UserId);
  
  console.log("Response:", { statusCode: 200, body: JSON.stringify(itemResponse) });
  return { statusCode: 200, body: JSON.stringify(itemResponse) };
}

async function fetchDomainId(UserId) {
  const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
  const conDB = await rds.createConnectionwithDB(UserId,true);
  const resultDB = await rds.getRecordFromRDS(conDB, query);
  await rds.endConnection(conDB);
  console.log({resultDB});
  
  if (resultDB.length > 0 && resultDB[0].value) {
    const parts = resultDB[0].value.split('domain/');
    return parts[parts.length - 1];
  }
  return null;
}

function buildSearchParams(data, domainId, customerDetail) {
  const hasConnectCase = data?.filters?.some(f => f.hasOwnProperty("connectCase"));
  const filters = enrichContactArnInFilters(data.filters, customerDetail);
  return {
    domainId,
    caseId: data.caseId,
    maxResults: hasConnectCase ? 10 : 5,
    nextToken: data.nextToken,
    filters,
  };
}

function enrichContactArnInFilters(filters, customerDetail) {
  if (!filters || !customerDetail) return filters;
  return filters.map(filter => {
    const contactArn = filter?.contact?.contactArn;
    if (contactArn && !contactArn.startsWith("arn:")) {
      return {
        ...filter,
        contact: {
          ...filter.contact,
          contactArn: `arn:aws:connect:${customerDetail.Region}:${customerDetail.AWSAccountNo}:instance/${customerDetail.AWSConnectNo}/contact/${contactArn}`,
        },
      };
    }
    return filter;
  });
}

async function searchWithRetry(client, params) {
  return await retryWithBackoff(async () => {
    const command = new SearchRelatedItemsCommand(params);
    return await client.send(command);
  }, 3);
}

async function retryWithBackoff(operation, maxRetries) {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      return await operation();
    } catch (error) {
      if (error.name === "TooManyRequestsException" && attempt < maxRetries - 1) {
        const delay = Math.pow(2, attempt) * 1000;
        console.log(`Retrying due to TooManyRequestsException (Attempt no ${attempt + 1}...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        attempt++;
      } else {
        throw error;
      }
    }
  }
}

async function enrichConnectCaseItems(relatedItems, client, domainId, UserId) {
  const connectCaseItems = relatedItems.filter(i => i.type === "ConnectCase");
  if (connectCaseItems.length === 0) return;
  
  const caseFieldsList = await getCasesFieldsList(client, domainId);
  
  for (const item of connectCaseItems) {
    const caseId = item.content.$unknown?.[1]?.caseId;
    if (!caseId) continue;
    
    const caseDetail = await getCaseDetails(client, domainId, caseId, caseFieldsList, UserId);
    item.caseDetails = caseDetail;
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

async function getAgentNames(items, UserId) {
  let userIds = [...new Set(
    items
      .filter(item => item.performedBy?.userArn)
      .map(item => item.performedBy.userArn.split('/').pop())
  )];
  userIds = userIds.filter(id => id !== undefined);
  if(userIds.length > 0){
    const sql = `SELECT UserId, FirstName, LastName FROM Users WHERE UserId IN (?)`;
    const conDB = await rds.createConnectionwithDB(UserId,true);
    const resultDB = await rds.getRecordFromRDS(conDB, sql, [userIds]);
    await rds.endConnection(conDB);
    console.log({resultDB});
    const userMap = resultDB.length > 0
      ? resultDB.reduce((map, user) => {
          map[user.UserId] = `${user.FirstName} ${user.LastName}`;
          return map;
        }, {})
      : {};
    items = items.map(item => {
      if (item.performedBy?.userArn) {
        const userId = item.performedBy.userArn.split('/').pop();
        item.performedBy.userName = userMap[userId] || "";
      } else {
        item.performedBy = { ...(item.performedBy || {}), userName: "" };
      }
      return item;
    });
    console.log("UpdatedItems:", items);
    return items;
  }
  // No userArn present on any item — set empty userName for all
  items = items.map(item => {
    item.performedBy = { ...(item.performedBy || {}), userName: "" };
    return item;
  });
  return items;
}

async function getCaseDetails(client, domainId, caseId, caseFieldsList, UserId) {

  const params = {
    domainId,
    caseId,
    fields: caseFieldsList
  };

  const caseResp = await client.send(new GetCaseCommand(params));
  if (!caseResp.fields.length) return null;

  const templateDetail = await getTemplateDetail(client, domainId, caseResp.templateId);
  const layoutId = Object.values(templateDetail.layoutConfiguration)[0];
  const layoutFields = await getLayoutDetails(client, layoutId, domainId);

  let mergedFields = await getBatchFields(client, layoutFields, domainId);
  mergedFields = addRequiredFieldsInResponse(mergedFields, templateDetail.requiredFields);
  mergedFields = await getFieldsOptionsList(client, domainId, mergedFields);
  mergedFields = embedValuesInFields(mergedFields, caseResp.fields);

  mergedFields.forEach(f => {
    if (f.fieldId === "case_id") {
      f.value = { stringValue: caseId };
    }
  });
  const statusField = caseResp.fields.find(f => f.id === "status");
  if (statusField) {
    mergedFields.push({
      fieldId: "status",
      name: "Status",
      type: "Text",
      value: statusField?.value
    });
  }
  const titleField = caseResp.fields.find(f => f.id === "title");
  if (titleField) {
    mergedFields.push({
      fieldId: "title",
      name: "Title",
      type: "Text",
      value: titleField?.value
    });
  }
  const lastUpdatedField = caseResp.fields.find(field => field.id === "last_updated_datetime");
  if (lastUpdatedField) {
    mergedFields.push({
      fieldId: "last_updated_datetime",
      name: "Last Updated Datetime",
      type: "Text",
      value: lastUpdatedField?.value
    });
  }

  const referenceNumberField = caseResp.fields.find(field => field.id === "reference_number");
  if (referenceNumberField) {
    mergedFields.push({
      fieldId: "reference_number",
      name: "Reference Number",
      type: "Text",
      value: referenceNumberField?.value
    });
  }

  return {
    caseId,
    fields: mergedFields,
    tags: caseResp.tags,
    templateId: caseResp.templateId,
    templateName: templateDetail.name,
    templateDescription: templateDetail.description
  };
}
async function getTemplateDetail(client, domainId, templateId) {
  return await client.send(new GetTemplateCommand({ domainId, templateId }));
}

async function getLayoutDetails(client, layoutId, domainId) {
  const layout = await client.send(new GetLayoutCommand({ domainId, layoutId }));
  const top = layout.content.basic.topPanel.sections[0].fieldGroup.fields;
  const more = layout.content.basic.moreInfo.sections[0].fieldGroup.fields;
  return [...top, ...(more || [])].map(f => ({ id: f.id }));
}

async function getBatchFields(client, fields, domainId) {
  fields = fields.map(f => typeof f === "string" ? { id: f } : f);
  
  if (!fields || fields.length === 0) {
    console.log("No fields to send to BatchGetFieldCommand. Returning empty array.");
    return [];
  }

  console.log("Sending fields to BatchGetFieldCommand:", JSON.stringify(fields, null, 2));
  
  const resp = await retryWithBackoff(async () => {
    const command = new BatchGetFieldCommand({ domainId, fields });
    return await client.send(command);
  }, 3);
  
  return resp.fields;
}


async function getFieldsOptionsList(client, domainId, caseFields) {
  const ids = caseFields.filter(f => f.type === "SingleSelect").map(f => f.fieldId);
  const promises = ids.map(id =>
    client.send(new ListFieldOptionsCommand({ domainId, fieldId: id }))
      .then(resp => ({ id, options: resp.options }))
  );

  const list = await Promise.all(promises);
  list.forEach(({ id, options }) => {
    caseFields.forEach(f => {
      if (f.fieldId === id) f.options = options;
    });
  });

  return caseFields;
}

async function getCasesFieldsList(client, domainId) {
  const resp = await client.send(new ListFieldsCommand({ domainId, maxResults: 100 }));
  return resp.fields.map(f => ({ id: f.fieldId }));
}

function addRequiredFieldsInResponse(caseFields, requiredFields) {
  const required = requiredFields.map(r => r.fieldId);
  return caseFields.map(f => ({ ...f, required: required.includes(f.fieldId) }));
}

function embedValuesInFields(caseFields, fields) {
  fields.forEach(f => {
    const match = caseFields.find(c => c.fieldId === f.id);
    if (match) match.value = f.value;
  });
  return caseFields;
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
    if (conDB) await rds.endConnection(conDB);
    console.log("Error getting customer details", error);
    throw error;
  }
}
