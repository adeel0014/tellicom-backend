const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Event params:", event.pathParameters); 
    try {
        // Validate path parameters
        const schema = Joi.object({
            customerId: Joi.string().required()
        }).unknown(true);

        const { error, value } = schema.validate(event.pathParameters);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid path parameters provided.",
                error.details
            );
        }

        const sql = `SELECT AWSCustomerID, ApiKey, TokenLimit, ContextStorage, ModelName, MaxTokens, Status 
                     FROM LLMConfiguration 
                     WHERE AWSCustomerID = ?`;
        const conDB = await rds.createConnectionwithDB('omningage', false);
        const llmConfig = await rds.getRecordFromRDS(conDB, sql, [value.customerId]);
        await rds.endConnection(conDB);

        if (llmConfig.length === 0) {
            console.log(`No active LLM configuration found for customer: ${value.customerId}`);
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.NOT_FOUND_404,
                "No LLM configuration found for the specified customer.",
                {}
            );
        }

        // Format response with LLM configuration data
        const responseData = {
            awsCustomerID: llmConfig[0].AWSCustomerID,
            apiKey: llmConfig[0].ApiKey,
            tokenLimit: llmConfig[0].TokenLimit,
            contextStorage: llmConfig[0].ContextStorage,
            modelName: llmConfig[0].ModelName,
            maxTokens: llmConfig[0].MaxTokens,
            status: llmConfig[0].Status,
        };
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "LLM configuration fetched successfully.",
            responseData
        );

    } catch (error) {
        console.log("Error in while getting LLM configuration:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};
