const rds = require("rds");
const joi = require("rds/node_modules/joi");
exports.handler = async (event, context, callback) => {
  try {
    const schema = joi.object().keys({
      userid: joi.string().required(),
    }).unknown(true);
    const { error, value } = schema.validate({...event.headers});
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    const supervisorId = event["requestContext"]["authorizer"]["agentId"]; // get supervisorId from authorizer

    // SQL stored procedure to fetch routing profiles for the supervisor
    const routingProfilesSp = `Call getSupervisorRoutingProfiles(?);`;
    const conDB = await rds.createConnectionwithDB(value.userid, true);
    const routingProfiles = await rds.getRecordFromRDS(conDB, routingProfilesSp, [supervisorId]);
    await rds.endConnection(conDB);
    if (routingProfiles[0]?.length) {
      return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Supervisor Routing Profiles fetched Successfully!", routingProfiles[0]);
    } else {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.FLAG, 204, "NO Routing Profiles found for Supervisor.");
    }
  } catch (error) {
    console.log("Error while fetching Supervisor Routing Profiles:", {
      error: error,
      userId: event.headers.userid,
      supervisorId: event["requestContext"]["authorizer"]["agentId"]
    });
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
  }
};