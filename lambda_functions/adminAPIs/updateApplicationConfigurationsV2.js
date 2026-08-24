const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let CryptoJS = require("rds/node_modules/crypto-js");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

const { ConnectClient, AssociateInstanceStorageConfigCommand, DisassociateInstanceStorageConfigCommand } = require("@aws-sdk/client-connect");

const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const stsClient = new STSClient();

const adminConfigSchema = Joi.object({
  id: Joi.number().integer().min(1),
  configName: Joi.string().required(),
  value: Joi.string().allow('', null),
  role: Joi.string().allow('', null),
  eventType: Joi.string().allow('', null).optional(),
  module: Joi.string().allow('', null).optional(),
  subModule: Joi.string().allow('', null).optional(),
  reason: Joi.string().allow('', null).optional()
});

const checkErrors = ({ id, value, configName, role = '', eventType, module, subModule, reason }) => {
  return adminConfigSchema.validate({ id, configName, value, role, eventType, module, subModule, reason });
};

// ai_generated_code: extracted from handler to reduce cognitive complexity (same validation loop)
function collectAdminConfigValidationErrors(configs) {
  const errors = [];
  configs.forEach((config) => {
    const valueToUpdate = config?.value?.toString() ?? '';
    const role = config?.role;
    const id = config?.id;
    const { eventType, module, subModule, reason } = config;
    const response = checkErrors({ role, id, value: valueToUpdate, configName: config.configName, eventType, module, subModule, reason });
    if (response.error) {
      errors.push(response);
    }
  });
  return errors;
}

// ai_generated_code: single-query prefetch of Admin_Configurations_V2 values by id (unchanged behavior)
async function fetchExistingAdminConfigValuesById(conDB, configs) {
  const payloadIds = [...new Set(configs.map((c) => c?.id).filter((id) => id != null && Number(id) >= 1))];
  const existingById = new Map();
  if (payloadIds.length === 0) {
    return existingById;
  }
  const idPlaceholders = payloadIds.map(() => '?').join(',');
  const selectExistingQuery = `SELECT id, value FROM Admin_Configurations_V2 WHERE id IN (${idPlaceholders})`;
  const existingRows = await rds.getRecordFromRDS(conDB, selectExistingQuery, payloadIds);
  for (const row of existingRows || []) {
    existingById.set(Number(row.id), row.value != null ? String(row.value) : '');
  }
  return existingById;
}

// ai_generated_code: true when every payload row exists in DB and value matches (enables 304 without writes)
function areAllConfigurationsUnchanged(configs, existingById) {
  if (!configs || configs.length === 0) {
    return false;
  }
  return configs.every((c) => {
    const valueToUpdate = c?.value?.toString() ?? '';
    const idKey = Number(c?.id);
    if (!Number.isFinite(idKey) || !existingById.has(idKey)) {
      return false;
    }
    return existingById.get(idKey) === valueToUpdate;
  });
}

// ai_generated_code: per-item updates, RealtimeSentiment, SQS audit (same control flow as previous handler loop)
async function applyAdminConfigurationUpdates(configs, conDB, existingById, query, UserId, timeNow, createdBy) {
  let results = {};
  for (let i = 0; i <= configs.length - 1; i++) {
    const configName = configs[i]?.configName;
    const valueToUpdate = configs[i]?.value?.toString() ?? '';
    const id = configs[i]?.id;

    const idKey = Number(id);
    const hasExistingRow = Number.isFinite(idKey) && existingById.has(idKey);
    const storedValueNormalized = hasExistingRow ? existingById.get(idKey) : undefined;
    if (hasExistingRow && storedValueNormalized === valueToUpdate) {
      continue;
    }

    console.log({ configName });
    if (configName === 'RealtimeSentiment') {
      console.log('Associate/Disassociate RealTime Sentiment');
      const { resultOfCrossAccountQuery, client } = await getCrossAccount(UserId);
      await handlingRealtimeSentiment(resultOfCrossAccountQuery, client, conDB, id, valueToUpdate);
    }

    const updatedResp = await rds.getRecordFromRDS(conDB, query, [valueToUpdate, id]);
    if (updatedResp.affectedRows > 0) {
      results = ({ ...results, [configs[i]?.key]: { value: valueToUpdate, id: id } });
      await sendAuditEventToSQS(configs[i], timeNow, UserId, createdBy);
    }
  }
  return results;
}

// ai_generated_code: 200 vs 402 response after successful transaction (same messages and status codes)
function respondAfterConfigurationUpdate(callback, resp, results) {
  if (Object.keys(results).length >= 1) {
    resp.statusCode = 200;
    resp.body = JSON.stringify({ message: "Data has been updated successfully", status: 200 });
    callback(null, resp);
    return;
  }
  resp.statusCode = 402;
  resp.body = JSON.stringify({ message: "Invalid data provided", status: 402 });
  callback(null, resp);
}

exports.handler = async (event, context, callback) => {
  console.log({ event });
  let UserId = event.headers.userid || event.headers.Userid;
  let resp = rds.response;
  let conDB;
  let transactionStarted = false;

  const body = JSON.parse(event.body);
  const configs = Array.isArray(body) ? body : [body];
  const createdBy = configs[0]?.createdBy;
  const query = 'UPDATE Admin_Configurations_V2 SET value = ? WHERE id = ?';

  const errors = collectAdminConfigValidationErrors(configs);

  if (errors.length || !UserId) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", errors.map((e) => e.error.details));
  }

  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const timezone = await rds.getTimezone(conDB);
    const timeNow = await rds.formatTimezone(timezone, new Date());
    const existingById = await fetchExistingAdminConfigValuesById(conDB, configs);

    if (areAllConfigurationsUnchanged(configs, existingById)) {
      resp.statusCode = 304;
      resp.body = JSON.stringify({ message: "No configuration changes detected.", status: 304 });
      callback(null, resp);
      return;
    }

    conDB.promise().beginTransaction();
    transactionStarted = true;

    const results = await applyAdminConfigurationUpdates(configs, conDB, existingById, query, UserId, timeNow, createdBy);

    conDB.promise().commit();
    respondAfterConfigurationUpdate(callback, resp, results);
  }
  catch (err) {
    console.log("ERROR: ", err);
    resp.statusCode = 500;
    resp.body = JSON.stringify({ message: "Something went wrong", status: 500 });
    if (transactionStarted && conDB) {
      await conDB.promise().rollback();
    }
    callback(null, resp);
  } finally {
    await rds.endConnection(conDB);
  }
};

async function getCrossAccount(UserId) {
  let client;
  const con = await rds.createConnectionwithDB('omningage', false);

  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  const CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);

  const sqlQuery = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID, CTRStreamARN from OmniCustomerDetails where AWSCustomerID = ?`;
  console.log({ sqlQuery });
  const resultOfCrossAccountQuery = await rds.getRecordFromRDS(con, sqlQuery, [CustomerId]);
  console.log({ resultOfCrossAccountQuery });
  await rds.endConnection(con);
  if (resultOfCrossAccountQuery[0]?.CrossAccountRole) {
    console.log('CUSTOMER CONNECT CLIENT');
    let stsParams = {
      RoleArn: resultOfCrossAccountQuery[0]?.CrossAccountRole,
      DurationSeconds: 1200,
      RoleSessionName: "cross-account-lambda-session" // any string
    };
    let stsCommand = new AssumeRoleCommand(stsParams);
    const stsResp = await stsClient.send(stsCommand);
    client = new ConnectClient({
      region: resultOfCrossAccountQuery[0]?.Region,
      credentials: {
        accessKeyId: stsResp.Credentials.AccessKeyId,
        secretAccessKey: stsResp.Credentials.SecretAccessKey,
        sessionToken: stsResp.Credentials.SessionToken,
      }
    });
  }
  else {
    console.log('DEFAULT CONNECT CLIENT');
    client = new ConnectClient({ region: resultOfCrossAccountQuery[0]?.Region });
  }
  return { resultOfCrossAccountQuery, client };
}

async function checkSentimentIdExist(conDB) {
  const checkIfExist = `SELECT configName, value FROM Admin_Configurations_V2 WHERE configName IN ('SentimentAssociationId','ChatSentimentAssociationId')`;
  const checkSentimentId = await rds.getRecordFromRDS(conDB, checkIfExist, []);
  console.log("SentimentAssociationId ", checkSentimentId);
  return checkSentimentId;
}

const getResourceType = (configName) => {
  return configName === "SentimentAssociationId"
    ? "REAL_TIME_CONTACT_ANALYSIS_VOICE_SEGMENTS"
    : "REAL_TIME_CONTACT_ANALYSIS_CHAT_SEGMENTS";
};

const getConfigName = (associationConfigName) => {
  return associationConfigName === "SentimentAssociationId"
    ? "SentimentAssociationId"
    : "ChatSentimentAssociationId";
};

const shouldAssociate = (associationId) => {
  return !(associationId.value && associationId.value != 0);
};

const shouldDisassociate = (associationId) => {
  return associationId.value && associationId.value != 0;
};

const associateSentiment = async (associationId, instanceId, streamArn, client, conDB) => {
  const resourceType = getResourceType(associationId.configName);
  const params = {
    InstanceId: instanceId,
    ResourceType: resourceType,
    StorageConfig: {
      StorageType: "KINESIS_STREAM",
      KinesisStreamConfig: {
        StreamArn: streamArn,
      },
    },
  };

  console.log("Associating storage config with params:", params);
  const command = new AssociateInstanceStorageConfigCommand(params);
  const response = await client.send(command);
  console.log("Association response:", response);

  const configName = getConfigName(associationId.configName);
  const updateQuery = `UPDATE Admin_Configurations_V2 SET value = ? WHERE configName = ?`;
  const updateResult = await rds.getRecordFromRDS(conDB, updateQuery, [response.AssociationId, configName]);
  console.log("Updated association ID:", updateResult);
};

const disassociateSentiment = async (associationId, instanceId, client, conDB) => {
  const resourceType = getResourceType(associationId.configName);
  const params = {
    AssociationId: associationId.value,
    InstanceId: instanceId,
    ResourceType: resourceType,
  };

  console.log("Disassociating storage config with params:", params);
  const command = new DisassociateInstanceStorageConfigCommand(params);
  const response = await client.send(command);
  console.log("Disassociation response:", response);

  const configName = getConfigName(associationId.configName);
  const deleteQuery = `UPDATE Admin_Configurations_V2 SET value = ? WHERE configName = ?`;
  const deleteResult = await rds.getRecordFromRDS(conDB, deleteQuery, [0, configName]);
  console.log("Cleared association ID:", deleteResult);
};

const processAssociations = async (associationIds, instanceId, streamArn, client, conDB) => {
  for (const associationId of associationIds) {
    if (shouldAssociate(associationId)) {
      await associateSentiment(associationId, instanceId, streamArn, client, conDB);
    }
  }
};

const processDisassociations = async (associationIds, instanceId, client, conDB) => {
  for (const associationId of associationIds) {
    if (shouldDisassociate(associationId)) {
      await disassociateSentiment(associationId, instanceId, client, conDB);
    }
  }
};

async function handlingRealtimeSentiment(resultOfCrossAccountQuery, client, conDB, Id, EnableRealtimeSentiment) {
  try {
    const associationIds = await checkSentimentIdExist(conDB);
    const instanceId = resultOfCrossAccountQuery[0]?.AWSConnectNo;
    const streamArn = resultOfCrossAccountQuery[0]?.CTRStreamARN;

    if (EnableRealtimeSentiment === '1') {
      await processAssociations(associationIds, instanceId, streamArn, client, conDB);
    } else {
      await processDisassociations(associationIds, instanceId, client, conDB);
    }
  } catch (error) {
    console.error("Error in handlingRealtimeSentiment:", error.message, {
      resultOfCrossAccountQuery,
      EnableRealtimeSentiment,
      Id,
    });
  }
}

const sendAuditEventToSQS = async (config, timeNow, userId, createdBy) => {
  if (config.eventType && config.module) {
    const auditMessage = {
      UserId: userId,
      DateCreated: timeNow,
      Name: config.configName,
      CreatedBy: createdBy,
      EventType: config.eventType,
      Module: config.module,
      SubModule: config.subModule,
      Reason: config.reason
    };

    const messageId = `${config.module}_${config.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${config.module}_${config.subModule}`,
      MessageDeduplicationId: messageId
    };

    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};