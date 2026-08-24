const rds = require("rds");
const Joi = require("rds/node_modules/joi");

let conDB;
exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  try {
    const schema = Joi.object({
      favouriteid: Joi.string().required(),
    }).unknown(true);

    const queryParameters = event.queryStringParameters || {};
    const { error, value } = schema.validate({ ...event.headers, ...queryParameters });

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid input data.",
        error.details
      );
    }


    const authClaims = event.requestContext.authorizer.claims;
    const userId = authClaims['custom:UserId'];

    conDB = await rds.createConnectionwithDB(userId, true);
    const query = `DELETE FROM IE_Favourite_Filters WHERE Id=?`;
    const result = await rds.getRecordFromRDS(conDB, query, [value.favouriteid]);
    await rds.endConnection(conDB);

    if (result.affectedRows) {
      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "Deleted Successfully",
        { affectedRows: result.affectedRows }
      );
    } else {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.FLAG,
        rds.apiResponseCodes.BAD_REQUEST_400,
        "INVALID_ID"
      );
    }
  } catch (err) {
    console.error("Error during Deleting favorite filter", {err, event});
    return rds.apiErrorResponse(  callback,  rds.apiResponseTypes.EXCEPTION,  rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,  "Internal server error."); 
  } 
};