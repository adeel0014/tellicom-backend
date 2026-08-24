const { TranslateClient, TranslateTextCommand } = require("@aws-sdk/client-translate");
const joi = require("rds/node_modules/joi");
const rds = require("rds");
const client = new TranslateClient();

exports.handler = async (event, context, callback) => {
    console.log("Event Body: ", event.body);
    const response = rds.response;
    try {
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

        // Validation schema
        const schema = joi.object({
            sourceLanguage: joi.string().required(),
            targetLanguage: joi.string().required(),
            Transcript: joi.array().items(joi.object().required()).min(1)
        }).unknown(true);

        // Validate request
        const { error, value } = schema.validate({ ...requestBody });
        if (error) {
            console.error("Payload validation error:", error);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided!", error.details);
        }

        // Create translation commands
        const translationCommands = value.Transcript.map((transcriptMessage) => {
            const { Content, ContentType } = transcriptMessage;
            if (Content && (ContentType === "text/plain" || ContentType === "text/markdown")) {
                return client.send(new TranslateTextCommand({
                    SourceLanguageCode: value.sourceLanguage,
                    TargetLanguageCode: value.targetLanguage,
                    Text: Content
                }));
            }
            return null;
        });

        // Execute all translations using Promise.allSettled
        const translationResults = await Promise.allSettled(translationCommands);

        // Update transcript with translations
        translationResults.forEach((result, index) => {
            if (result.status === "fulfilled" && result.value) {
                value.Transcript[index].Content = result.value.TranslatedText;
            }
        });

        response.statusCode = 200;
        response.body = JSON.stringify(value);
        callback(null, response);
    }
    catch (error) {
        console.error("Error while translation:", error);
        response.statusCode = 500;
        response.body = JSON.stringify({ message: "Internal server error" });
        callback(null, response);
    }
};