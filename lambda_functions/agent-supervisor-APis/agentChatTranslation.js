const { TranslateClient, TranslateTextCommand } = require("@aws-sdk/client-translate"); // CommonJS import
const Joi = require("rds/node_modules/joi");
const rds = require('rds');

exports.handler = async function (event, context, callback) {
  console.log("Event:", { params: event.body, headers: event.headers });
  const response = rds.response;
  try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const schema = Joi.object().keys({
      sourceLanguage: Joi.string().required(),
      targetLanguage: Joi.string().default("en"),
      messageContent: Joi.string().required(),
    }).unknown(true);

    const { error, value } = schema.validate(body);
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    const params = {
      SourceLanguageCode: value.sourceLanguage,
      TargetLanguageCode: value.targetLanguage,
      Text: value.messageContent,
    };
    const client = new TranslateClient();
    const command = new TranslateTextCommand(params);
    const translateResp = await client.send(command);

    response.statusCode = 200;
    response.body = JSON.stringify(translateResp);
    callback(null, response);
  }
  catch (error) {
    console.log("Error in chat translation", error, event.body);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};