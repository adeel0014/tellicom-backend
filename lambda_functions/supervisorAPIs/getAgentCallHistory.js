const rds = require("rds");
const moment = require("rds/node_modules/moment-timezone");
const Joi = require("rds/node_modules/joi");

let dbConnection;

exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
      agentId: Joi.string().uuid().required(),
      timezone: Joi.string().required(),
    }).unknown(true);

    const queryParameters = event.queryStringParameters || {};
    const { error, value } = schema.validate({ ...queryParameters, ...event.headers });

    if (error) {
      console.error("Validation Error:", error.details);
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid input data.",
        error.details
      );
    }

    const currentDate = moment().tz(value.timezone); // Get the current date in the specified timezone
    const startOfDay = currentDate.clone().startOf('day').format("YYYY-MM-DD HH:mm:ss");
    const endOfDay = currentDate.clone().endOf('day').format("YYYY-MM-DD HH:mm:ss");

    const sql = `
      SELECT d.ContactId, d.ContactAddress, d.InitiationTimestamp,
             d.AgentInteractionDuration, d.CustomerHoldDuration, d.ACW, d.QueueName,
             d.InitiationMethod, d.Channel, d.DisconnectReason
      FROM Call_Detail d
      WHERE d.UserId = ?
      AND d.InitiationTimestamp BETWEEN ? AND ?
      ORDER BY d.InitiationTimestamp DESC
    `;
    
    const fields = [value.agentId, startOfDay, endOfDay];
    dbConnection = await rds.createConnectionwithDB(value.userid, true);
    const contacts = await rds.getRecordFromRDS(dbConnection, sql, fields);

    if (contacts && !contacts.length) {
      console.log('Contact history not found in DB');
      await rds.endConnection(dbConnection);
      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "No contact history found for the provided user.",
        []
      );
    }

    const contactIds = contacts.map(item => item.ContactId);

    const wrapupQuery = `SELECT w.WrapupId, w.Name, c.ContactId FROM Wrapup_Codes w LEFT OUTER JOIN Contact_Wrapup c ON c.WrapupId = w.WrapupId WHERE c.ContactId IN (?)`;
    const tagQuery = `SELECT t.TagId, t.Name, c.ContactId FROM Tag t LEFT OUTER JOIN Contact_Tag c ON c.TagId = t.TagId WHERE c.ContactId IN (?)`;
    const notesQuery = `SELECT CN.Description, CN.ContactId FROM Contact_Notes CN WHERE CN.ContactId IN (?)  ORDER BY CN.UpdatedDate DESC`;
    const summaryQuery = `SELECT Summary, ContactId FROM Post_Contact_Analytics WHERE ContactId IN (?)`;


    const [wrapups, tags, notes, summaries] = await Promise.all([
      rds.getRecordFromRDS(dbConnection, wrapupQuery, [contactIds]),
      rds.getRecordFromRDS(dbConnection, tagQuery, [contactIds]),
      rds.getRecordFromRDS(dbConnection, notesQuery, [contactIds]),
      rds.getRecordFromRDS(dbConnection, summaryQuery, [contactIds]),
    ]);

    await rds.endConnection(dbConnection);

    const contactData = contacts.map(contact => {
      const wrapupData = wrapups.filter(w => w.ContactId === contact.ContactId);
      const tagData = tags.filter(t => t.ContactId === contact.ContactId);
      const noteData = notes.filter(n => n.ContactId === contact.ContactId);
      const summaryData = summaries.filter(s => s.ContactId === contact.ContactId);

      return {
        ContactId: contact.ContactId,
        StartTime: contact.InitiationTimestamp,
        Duration: contact.AgentInteractionDuration + contact.CustomerHoldDuration + contact.ACW,
        Phone: contact.ContactAddress,
        CallType: contact.InitiationMethod,
        Channel: contact.Channel,
        DisconnectReason: contact.DisconnectReason,
        Queue: contact.QueueName,
        WrapUp: wrapupData || [],
        Tag: tagData || [],
        Note: noteData?.length? noteData[0].Description : null,
        Summary: summaryData?.length? summaryData[0].Summary : null,
      };
    });

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Agent history fetched successfully.",
      contactData
    );
  } catch (err) {
    console.error("Error while fetching agent call history details:", { err, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};
