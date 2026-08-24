const rds = require('rds');
const Joi = require("rds/node_modules/joi");

let conDB;
exports.handler = async (event, context, callback) => {
  try {
    console.log("Event", { Params: event.queryStringParameters, headers: event.headers });
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      contactId: Joi.string().required(),
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }
    
    const query = `SELECT Summary FROM Post_Contact_Analytics WHERE ContactId = ?`;
    conDB = await rds.createConnectionwithDB(value.userid, true);
    const result = await rds.getRecordFromRDS(conDB, query, [value.contactId]);
    await rds.endConnection(conDB);
    if (result.length) {
      return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Summary fetch successfully.", result[0].Summary);
    } else {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.FLAG, 204, "Summary not found.");
    }
  } catch (error) {
    console.log("Error to get contact summary:", error);
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal server error.");
  }
};