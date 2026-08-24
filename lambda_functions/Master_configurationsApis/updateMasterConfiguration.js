const rds = require("rds");

exports.handler = async (event, context, callback) => {
  let response = rds.response;
  let conDB;
  try {
    const { UserId, payload } = parseRequest(event);
    conDB = await rds.createConnectionwithDB('omningage', false);
    
    await updateExpiryDateIfProvided(conDB, UserId, payload.ExpiryDate);
    await updateMasterConfiguration(conDB, UserId, payload);
    await updateLLMConfiguration(conDB, UserId, payload);
    await rds.endConnection(conDB);
    
    return buildSuccessResponse(callback, response);
  } catch (err) {
    console.log('Error while updating master configuration : ', { err, event });
    if (conDB) await rds.endConnection(conDB);
    return buildErrorResponse(callback, response);
  }
};

function parseRequest(event) {
  console.log(event);
  
  if (!event.pathParameters?.customerid || !event.body) {
    throw new Error('Missing required params: customerid or body');
  }
  
  const UserId = event.pathParameters.customerid;
  console.log({ UserId });
  
  if (!event.body) {
    throw new Error('Missing request body');
  }
  
  const body = JSON.parse(event.body);
  console.log({ event: body });
  
  return {
    UserId,
    payload: extractPayloadFields(body)
  };
}

function extractPayloadFields(body) {
  const fieldMappings = [
    'ConnectAdmin', 'MSTeams', 'Email', 'VideoCalling', 'Facebook', 'Whatsapp',
    'Wallboard', 'ExpiryDate', 'InternalChat', 'SMS', 'CrmLite', 'AISuggestion',
    'OmniManagedAiApi', 'AIFeature', 'ContextSummary', 'SubscriptionType', 'channel', 'Evaluations',
    'InternalCalling', 'TaskManagement', 'Twitter', 'CasesManagement', 'ProductFeedback'
  ];
  
  const payload = {};
  
  // Handle IQ special case
  if (body.hasOwnProperty("IQ")) {
    payload.IQ = body["IQ"];
    payload.IqType = body["IQ"] == 0 ? 0 : body["IqType"];
  }
  if (body.hasOwnProperty("IqType") && !payload.hasOwnProperty("IQ")) {
    payload.IqType = body["IqType"];
  }
  
  // Handle other fields
  fieldMappings.forEach(field => {
    if (body.hasOwnProperty(field)) {
      payload[field] = body[field];
    }
  });
  
  return payload;
}

async function updateExpiryDateIfProvided(conDB, UserId, ExpiryDate) {
  if (ExpiryDate) {
    const update = `update OmniCustomerDetails SET ExpiryDate = ? Where AWSCustomerID = ?`;
    await rds.getRecordFromRDS(conDB, update, [ExpiryDate, UserId]);
  }
}

async function updateMasterConfiguration(conDB, UserId, payload) {
  const masterConfigFields = [
    'IQ', 'IqType', 'ConnectAdmin', 'MSTeams', 'Email', 'VideoCalling',
    'Facebook', 'Whatsapp', 'Wallboard', 'InternalChat', 'SMS', 'CrmLite',
    'AISuggestion', 'OmniManagedAiApi', 'AIFeature', 'ContextSummary', 'SubscriptionType', 'Evaluations',
    'InternalCalling', 'TaskManagement', 'Twitter', 'CasesManagement', 'ProductFeedback'
  ];
  
  const updates = [];
  const fields = [];
  
  masterConfigFields.forEach(field => {
    if (payload.hasOwnProperty(field)) {
      updates.push(`${field}=?`);
      fields.push(payload[field]);
    }
  });
  
  if (updates.length === 0) {
    return { affectedRows: 0 };
  }
  
  fields.push(UserId);
  const sql = `UPDATE Master_Configuration SET ${updates.join(', ')} WHERE AWSCustomerID=?`;
  const result = await rds.getRecordFromRDS(conDB, sql, fields);
  console.log({ result });
  return result;
}

async function updateLLMConfiguration(conDB, UserId, payload) {
  if (!payload.channel) {
    return { affectedRows: 0 };
  }

  const email = payload.channel.email || 0;
  const chat = payload.channel.chat || 0;

  // Check if LLMConfiguration exists
  const checkSql = `SELECT id FROM LLMConfiguration WHERE AWSCustomerID = ?`;
  const existing = await rds.getRecordFromRDS(conDB, checkSql, [UserId]);

  if (existing.length > 0) {
    // Update existing record
    const updateSql = `UPDATE LLMConfiguration SET email = ?, chat = ?, UpdatedAt = CURRENT_TIMESTAMP WHERE AWSCustomerID = ?`;
    return await rds.getRecordFromRDS(conDB, updateSql, [email, chat, UserId]);
  } else {
    // Insert new record
    const insertSql = `INSERT INTO LLMConfiguration (AWSCustomerID, email, chat, status, OmniManaged) VALUES (?, ?, ?, 'active', 0)`;
    return await rds.getRecordFromRDS(conDB, insertSql, [UserId, email, chat]);
  }
}

function buildSuccessResponse(callback, response) {
  response.statusCode = 200;
  response.body = JSON.stringify("Data has been updated successfully");
  callback(null, response);
}

function buildErrorResponse(callback, response) {
  response.statusCode = 500;
  response.body = JSON.stringify({ message: "Internal Server Error" });
  callback(null, response);
}