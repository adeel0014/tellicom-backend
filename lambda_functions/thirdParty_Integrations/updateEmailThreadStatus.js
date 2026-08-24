const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  console.log({ event });
  try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const schema = Joi.object({
      userid: Joi.string().required(),
      threadId: Joi.number().required(),
      isActive: Joi.number().required(),
      activityIds: Joi.array().items(Joi.number()).min(1).required(),
    }).unknown(true);
    const { error, value } = schema.validate({ ...event.headers, ...body });
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or headers provided.",
        error.details
      );
    };
    const updateThreadSQL = `UPDATE Email_Thread SET IsActive = ? WHERE ThreadId = ?`;
    const activityUpdateSQL = `UPDATE Email_Activity SET Status = ? WHERE ActivityId IN (?)`;
    const conDB = await rds.createConnectionwithDB(value.userid, true);
    await Promise.all([
      rds.getRecordFromRDS(conDB, updateThreadSQL, [value.isActive, value.threadId]),
      rds.getRecordFromRDS(conDB, activityUpdateSQL, ['complete', value.activityIds])
    ]);
    await rds.endConnection(conDB);
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Email Thread Status updated successfully.",
      {}
    );
  } catch (error) {
    console.log("Error while updating email thread status:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};