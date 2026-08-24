const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  console.log("UserId:", event.headers.userid);
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
    }).unknown(true);
    const { error, value } = schema.validate({ ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }
    const sql = `SELECT a.Id, a.Announcement, a.Type, a.StartDateTime, a.ExpiryDateTime, a.CreatedBy, a.UpdatedBy, 
        ar.RoutingProfileId FROM Announcements a LEFT JOIN Announcements_RoutingProfile ar ON a.Id = ar.AnnouncementId 
        WHERE a.IsDeleted = 0 ORDER BY a.Id DESC`;

    const conDB = await rds.createConnectionwithDB(value.userid, true);
    const result = await rds.getRecordFromRDS(conDB, sql, []);
    await rds.endConnection(conDB);
    if (!result.length) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND, "No Announcements Found.");
    }
    const announcements = groupAnnouncements(result);
    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcements fetched Successfully.", announcements);
  }
  catch (error) {
    console.log("Error getting announcements:", { error, userId: event.headers.userid });
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
  }
};

const groupAnnouncements = (announcements) => {
  try {
    const announcementsMap = new Map();
    announcements.forEach(item => {
      const { RoutingProfileId, ...keyProps } = item;
      const key = JSON.stringify(keyProps);

      if (!announcementsMap.has(key)) {
        announcementsMap.set(key, { ...keyProps, AssociatedRoutingProfiles: [] });
      }
      announcementsMap.get(key).AssociatedRoutingProfiles.push(RoutingProfileId);
    });
    return Array.from(announcementsMap.values());
  } catch (error) {
    console.log("Error while grouping announcements:", { error, announcements });
    throw error;
  }
};