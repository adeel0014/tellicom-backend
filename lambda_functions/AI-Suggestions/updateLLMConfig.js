const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

exports.handler = async (event, _context, callback) => {
  console.log("Event:", event);
  let conDB;
  try {
    const validatedData = parseAndValidateRequest(event, callback);
    if (validatedData.error) {
      return validatedData.error;
    }

    conDB = await rds.createConnectionwithDB('omningage', false);
    const result = await processLLMConfiguration(conDB, validatedData.value, callback);
    await rds.endConnection(conDB);

    if (result.error) {
      return result.error;
    }

    await clearLLMCache(validatedData.value.customerId, validatedData.value.omniManagedAiApi);
    await sendAuditEventToSQS(validatedData.value, result.operation);
    return buildSuccessResponse(callback, result.operation, result.customerId);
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

function parseAndValidateRequest(event, callback) {
  const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  const authClaims = event.requestContext.authorizer.claims;
  body.userId = authClaims['custom:UserId'];

  const schema = Joi.object({
    userId: Joi.string().required(),
    omniManagedAiApi: Joi.number().required(),
    apiKey: Joi.string().optional(),
    modelName: Joi.string().optional(),
    instructions: Joi.string().optional(),
    eventType: Joi.string().optional(),
    module: Joi.string().optional(),
    subModule: Joi.string().optional(),
    reason: Joi.string().optional(),
    createdBy: Joi.string().optional(),
    configName: Joi.string().optional()
  }).unknown(true);

  const { error, value } = schema.validate({ ...body });
  if (error) {
    return {
      error: rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or path parameters provided.",
        error.details
      )
    };
  }

  return {
    value: {
      ...value,
      customerId: rds.decrypt(value.userId),
      omniManagedAiApi: body.omniManagedAiApi
    }
  };
}

async function processLLMConfiguration(conDB, data, callback) {
  const existingConfig = await checkExistingConfig(conDB, data.customerId, data.omniManagedAiApi);

  const duplicateError = checkDuplicateApiKey(data, existingConfig, callback);
  if (duplicateError) {
    return { error: duplicateError };
  }
  let operation;
  let llmConfigResult;
  if (existingConfig.length === 0) {
    llmConfigResult = await insertLLMConfig(conDB, data);
    operation = 'created';
  } else {
    llmConfigResult = await updateLLMConfig(conDB, data, existingConfig[0]);
    operation = 'updated';
  }
  const llmConfigSuccess = llmConfigResult.affectedRows > 0 || llmConfigResult.insertId;
  if (!llmConfigSuccess) {
    return {
      error: rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.BAD_REQUEST_400,
        "Failed to process Master configuration and LLM configuration."
      )
    };
  }

  return { operation, customerId: data.customerId };
}

async function checkExistingConfig(conDB, customerId, omniManaged) {
  const checkSql = `SELECT id, ApiKey, ModelName, Instructions FROM LLMConfiguration WHERE AWSCustomerID = ? AND OmniManaged = ?`;
  return await rds.getRecordFromRDS(conDB, checkSql, [customerId, omniManaged]);
}

function checkDuplicateApiKey(data, existingConfig, callback) {
  if (existingConfig.length > 0 && data?.apiKey && data.apiKey === existingConfig[0]?.ApiKey) {
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.CONFLICT_409,
      "Duplicate ApiKey detected. Please use a unique Gemini ApiKey."
    );
  }
  return null;
}

async function insertLLMConfig(conDB, data) {
  const insertSql = `INSERT INTO LLMConfiguration (AWSCustomerID, ApiKey, ModelName, Instructions, status, OmniManaged) 
                          VALUES (?, ?, ?, ?, ?, ?)`;
  const insertFields = [
    data.customerId,
    data.apiKey || null,
    data.modelName || null,
    data.instructions || null,
    "active",
    data.omniManagedAiApi
  ];
  return await rds.getRecordFromRDS(conDB, insertSql, insertFields);
}

async function updateLLMConfig(conDB, data, existing) {
  const updateSql = `UPDATE LLMConfiguration SET 
                          ApiKey = ?, 
                          ModelName = ?, 
                          Instructions = ?,
                          UpdatedAt = CURRENT_TIMESTAMP
                          WHERE AWSCustomerID = ? AND OmniManaged = ?`;
  const updateFields = [
    data.apiKey !== undefined ? data.apiKey : existing.ApiKey,
    data.modelName !== undefined ? data.modelName : existing.ModelName,
    data.instructions !== undefined ? data.instructions : existing.Instructions,
    data.customerId,
    data.omniManagedAiApi
  ];
  return await rds.getRecordFromRDS(conDB, updateSql, updateFields);
}

async function clearLLMCache(customerId, omniManaged) {
  try {
    console.log("Clearing cache for LLM configuration", omniManaged);
    const cacheKey = `llm_config_${customerId}_isOmniManaged_${omniManaged}`;
    const redisClient = await rds.getCacheConnection(process.env.cacheURL);
    await redisClient.del(cacheKey);
    await redisClient.quit();
    console.log("Cache cleared successfully for key:", cacheKey);
  } catch (error) {
    console.error("Error clearing cache:", error);
  }
}

async function sendAuditEventToSQS(data, operation) {
  if (data.eventType && data.module) {
    const auditMessage = {
      UserId: data.userId,
      DateCreated: new Date().toISOString(),
      Name: data.configName,
      CreatedBy: data.createdBy,
      EventType: data.eventType,
      Module: data.module,
      SubModule: data.subModule,
      Reason: data.reason
    };
    const messageId = `${data.module}_${data.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${data.module}_${data.subModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      await sqs.send(new SendMessageCommand(params));
      console.log("Audit log sent to SQS");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
}

function buildSuccessResponse(callback, operation, customerId) {
  return rds.apiSuccessResponse(
    callback,
    rds.apiResponseTypes.INFORMATION,
    rds.apiResponseCodes.OK_200,
    `LLM configuration has been ${operation} successfully.`,
    { operation, customerId }
  );
}