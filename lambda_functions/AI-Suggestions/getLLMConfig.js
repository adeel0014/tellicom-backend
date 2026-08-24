const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  console.log("Event params:", event.pathParameters);
  const omniManaged = event.queryStringParameters?.omniManaged; 
  let conDB;
  try {
    const schema = Joi.object({
      userid: Joi.string().required()
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.headers });
    if (error) {
      return rds.apiErrorResponse(
        callback, 
        rds.apiResponseTypes.ERRORS, 
        rds.apiResponseCodes.UNPROCESSABLE_422, 
        "Invalid payload or header provided.", 
        error.details);
    }
    const customerId = rds.decrypt(value.userid);
    const sql = `SELECT AWSCustomerID, ApiKey, TokenLimit, ContextStorage, ModelName, MaxTokens, Status, Instructions 
                     FROM LLMConfiguration 
                     WHERE AWSCustomerID = ? AND OmniManaged = ?`;
    conDB = await rds.createConnectionwithDB('omningage', false);
    const llmConfig = await rds.getRecordFromRDS(conDB, sql, [customerId, omniManaged]);
    await rds.endConnection(conDB);
    
    // Get OmniManagedAiApi value
    const adminSql = "SELECT value FROM Admin_Configurations_V2 WHERE configName = 'OmniManagedAiApi';";
    conDB = await rds.createConnectionwithDB(value.userid, true);
    const adminConfig = await rds.getRecordFromRDS(conDB, adminSql, []);
    await rds.endConnection(conDB);

    if (llmConfig.length === 0) {
      console.log(`No active LLM configuration found for customer: ${customerId}`);
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.NOT_FOUND_404,
        "No LLM configuration found for the specified customer.",
        {}
      );
    }

    // Check if sensitive fields should be excluded based on admin configuration
    const omniManagedAi = adminConfig?.length && adminConfig[0].value === '1';

    // Format response with LLM config details
    const responseData = {
      awsCustomerID: llmConfig[0].AWSCustomerID,
      tokenLimit: llmConfig[0].TokenLimit,
      contextStorage: llmConfig[0].ContextStorage,
      maxTokens: llmConfig[0].MaxTokens,
      status: llmConfig[0].Status,
      instructions: llmConfig[0].Instructions,
      ...(!omniManagedAi && { 
        modelName: llmConfig[0].ModelName,
        apiKey: llmConfig[0].ApiKey 
      })
    };
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "LLM configuration fetched successfully.",
      responseData
    );

  } catch (error) {
    console.log("Error while getting LLM configuration:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};
