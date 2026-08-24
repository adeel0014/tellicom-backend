const rds = require('rds');
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    requestBody.agentId = event["requestContext"]["authorizer"]["agentId"];
    console.log("Request Body:", requestBody);
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            agentId: Joi.string().required(),
            routingProfileId: Joi.string().required(),
            role: Joi.string().default("agent")
        }).unknown(true);        
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }
        let routingProfilesIds = null;
        const announcementSQL = `SELECT a.Id, a.Announcement, a.Type, a.StartDateTime, a.ExpiryDateTime, 
                GROUP_CONCAT(ar.RoutingProfileId SEPARATOR ', ') AS RoutingProfileIds FROM Announcements a INNER JOIN Announcements_RoutingProfile ar 
                ON a.Id = ar.AnnouncementId WHERE ar.RoutingProfileId IN (?) AND a.IsDeleted = 0 AND (a.StartDateTime <= ? AND a.ExpiryDateTime >= ?)
                GROUP BY a.Id, a.Announcement, a.Type, a.StartDateTime, a.ExpiryDateTime;`;
        conDB = await rds.createConnectionwithDB(value.userid, true);
        if (value.role !== "agent") {
            const routingProfilesSp = `Call getSupervisorRoutingProfiles(?);`;
            const resultRP = await rds.getRecordFromRDS(conDB, routingProfilesSp, [value.agentId]);
            const supervisorIds = resultRP?.[0]?.map(({ RoutingProfileId }) => RoutingProfileId) || [];
            routingProfilesIds = Array.from(new Set([...supervisorIds, value.routingProfileId]));
        } else {
            routingProfilesIds = [value.routingProfileId];
        }
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());
        const announcements = await rds.getRecordFromRDS(conDB, announcementSQL, [routingProfilesIds, timeNow, timeNow]);
        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcements fetched Successfully!", announcements);
    }
    catch (error) {
        console.log("Error while getting Announcements:", { error, event: requestBody });
        if (conDB) {
            await rds.endConnection(conDB);
        }
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};