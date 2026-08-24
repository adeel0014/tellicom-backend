const rds = require("rds");
const Joi = require("rds/node_modules/joi");

const validateRequest = (event) => {
  const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  console.log("Request body:", body);

  const schema = Joi.object({
    customerId: Joi.string().required(),
    aiSuggestion: Joi.number().integer().min(0).max(1).required(),
    omniManagedAiApi: Joi.number().integer().min(0).max(1).required(),
    apiKey: Joi.string().max(230).optional(),
    tokenLimit: Joi.string().max(50).optional(),
    contextStorage: Joi.string().max(50).optional(),
    modelName: Joi.string().max(60).optional(),
    maxTokens: Joi.string().max(50).optional(),
    status: Joi.string().valid('inactive', 'active', 'revoked').optional()
  }).unknown(true);

  return schema.validate({ ...body, ...event.pathParameters });
};

const updateMasterConfig = async (conDB, value) => {
  const sql = `UPDATE Master_Configuration SET 
                  AISuggestion = ?, 
                  OmniManagedAiApi = ?
                  WHERE AWSCustomerID = ?`;
  return await rds.getRecordFromRDS(conDB, sql, [
    value.aiSuggestion,
    value.omniManagedAiApi,
    value.customerId
  ]);
};

const checkExistingConfig = async (conDB, customerId, omniManaged) => {
  const sql = `SELECT id FROM LLMConfiguration WHERE AWSCustomerID = ? AND OmniManaged = ?`;
  return await rds.getRecordFromRDS(conDB, sql, [customerId, omniManaged]);
};

const resolveApiKey = async (conDB, value, omniManaged) => {
  if (value.omniManagedAiApi !== 1 || !value.apiKey) {
    return value.omniManagedAiApi === 1 ? value.apiKey : null;
  }

  const duplicateSql = `SELECT id FROM LLMConfiguration WHERE ApiKey = ? AND AWSCustomerID != ? AND OmniManaged != ?`;
  const duplicateCheck = await rds.getRecordFromRDS(conDB, duplicateSql, [value.apiKey, value.customerId, omniManaged]);
  
  if (duplicateCheck.length === 0) {
    return value.apiKey;
  }

  const currentKeySql = `SELECT ApiKey FROM LLMConfiguration WHERE AWSCustomerID = ? AND OmniManaged = ?`;
  const currentKeyResult = await rds.getRecordFromRDS(conDB, currentKeySql, [value.customerId, omniManaged]);
  return currentKeyResult[0]?.ApiKey || null;
};

const buildLLMFields = (value, omniManaged, apiKey) => {
  const baseFields = {
    customerId: value.customerId,
    contextStorage: value.contextStorage || null
  };

  if (omniManaged === 0) {
    return baseFields;
  }

  return {
    ...baseFields,
    apiKey,
    tokenLimit: value.tokenLimit || null,
    modelName: value.modelName || null,
    maxTokens: value.maxTokens || null,
    status: value.status || "active"
  };
};

const insertLLMConfig = async (conDB, fields, omniManaged) => {
  if (omniManaged === 0) {
    const sql = `INSERT INTO LLMConfiguration (AWSCustomerID, ContextStorage, OmniManaged, status) 
                    VALUES (?, ?, ?, ?)`;
    return await rds.getRecordFromRDS(conDB, sql, [
      fields.customerId,
      fields.contextStorage,
      omniManaged,
      fields.status || 'active'
    ]);
  }

  const sql = `INSERT INTO LLMConfiguration (AWSCustomerID, ApiKey, TokenLimit, ContextStorage, ModelName, MaxTokens, Status, OmniManaged) 
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
  return await rds.getRecordFromRDS(conDB, sql, [
    fields.customerId,
    fields.apiKey,
    fields.tokenLimit,
    fields.contextStorage,
    fields.modelName,
    fields.maxTokens,
    fields.status,
    omniManaged
  ]);
};

const updateLLMConfig = async (conDB, fields, omniManaged, customerId) => {
  if (omniManaged === 0) {
    const sql = `UPDATE LLMConfiguration SET 
                    ContextStorage = ?,
                    status = ?,
                    UpdatedAt = CURRENT_TIMESTAMP
                    WHERE AWSCustomerID = ? AND OmniManaged = ?`;
    return await rds.getRecordFromRDS(conDB, sql, [
      fields.contextStorage,
      fields.status || 'active',
      customerId,
      omniManaged
    ]);
  }

  const sql = `UPDATE LLMConfiguration SET 
                  ApiKey = ?, 
                  TokenLimit = ?, 
                  ContextStorage = ?,
                  ModelName = ?,
                  MaxTokens = ?, 
                  Status = ?,
                  UpdatedAt = CURRENT_TIMESTAMP
                  WHERE AWSCustomerID = ? AND OmniManaged = ?`;
  return await rds.getRecordFromRDS(conDB, sql, [
    fields.apiKey,
    fields.tokenLimit,
    fields.contextStorage,
    fields.modelName,
    fields.maxTokens,
    fields.status,
    customerId,
    omniManaged
  ]);
};

const handleLLMConfigUpsert = async (conDB, value, omniManaged, apiKey) => {
  const existingConfig = await checkExistingConfig(conDB, value.customerId, omniManaged);
  const fields = buildLLMFields(value, omniManaged, apiKey);
  
  if (existingConfig.length === 0) {
    const result = await insertLLMConfig(conDB, fields, omniManaged);
    return { result, operation: 'created' };
  }

  const result = await updateLLMConfig(conDB, fields, omniManaged, value.customerId);
  
  const revertpreviousConfigStatusSql = `UPDATE LLMConfiguration SET 
                                            Status = 'inactive',
                                            UpdatedAt = CURRENT_TIMESTAMP
                                            WHERE AWSCustomerID = ? AND OmniManaged != ?`;
  await rds.getRecordFromRDS(conDB, revertpreviousConfigStatusSql, [value.customerId, omniManaged]);
  
  return { result, operation: 'updated' };
};

exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  let conDB;

  try {
    const { error, value } = validateRequest(event);

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or path parameters provided.",
        error.details
      );
    }

    conDB = await rds.createConnectionwithDB('omningage', false);
    
    const masterConfigResult = await updateMasterConfig(conDB, value);
    const omniManaged = value?.omniManagedAiApi;
    const apiKey = await resolveApiKey(conDB, value, omniManaged);
    const { result: llmResult, operation } = await handleLLMConfigUpsert(conDB, value, omniManaged, apiKey);

    await rds.endConnection(conDB);

    const masterConfigSuccess = masterConfigResult.affectedRows > 0;

    const llmConfigSuccess = llmResult.affectedRows > 0 || llmResult.insertId;
    if (masterConfigSuccess && llmConfigSuccess) {
      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        `Master configuration and LLM configuration have been ${operation} successfully.`,
        {
          customerId: value.customerId,
          operation
        }
      );
    }

    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.BAD_REQUEST_400,
      "Failed to process Master configuration and LLM configuration."
    );
  } catch (error) {
    console.log("Error in while updating llm configuration:", { error, event });
    if (conDB) {
      await rds.endConnection(conDB);
    }

    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};