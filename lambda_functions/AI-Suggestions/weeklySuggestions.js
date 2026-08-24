const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

exports.handler = async (event, context, callback) => {
  let conDB;
  try {
    await validateRequest(event);

    const userId = event.headers.userid;
    const channel = event.queryStringParameters?.channel;
    
    console.log('Query parameters:', event.queryStringParameters);

    conDB = await rds.createConnectionwithDB(userId, true);

    const timezone = await rds.getTimezone(conDB);
    if (!timezone) {
      throw new Error("TimeZone not found!");
    }

    const localNow = moment().tz(timezone);
    const localStartOfDay = localNow.startOf("day");
    const localEndOfDay = localNow.endOf("day");

    const startDateUTC = localStartOfDay.clone().utc().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
    const endDateUTC = localEndOfDay.clone().utc().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");

    const records = await getRecords(conDB, startDateUTC, endDateUTC, channel);

    const dailyStats = groupByDay(records, timezone);
    
    await rds.endConnection(conDB);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Data Retrieved Successfully.",
      { dailyStats }
    );
  } catch (error) {
    console.error("Error in GetDailyAISuggestions lambda:", { error, event });
    
    if (conDB) await rds.endConnection(conDB);

    const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
      message: "Internal Server Error.",
      statusCode: rds.apiResponseCodes.SERVER_ERROR_500
    };

    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      statusCode,
      message,
      error
    );
  }
};

async function validateRequest(event) {
  const schema = Joi.object({
    headers: Joi.object({
      userid: Joi.string().required(),
    }).required(),
    queryStringParameters: Joi.alternatives().try(
      Joi.object({
        channel: Joi.string()
          .valid("email", "chat")
          .allow("", null)
          .optional()
      }),
      Joi.allow(null)
    ).optional(),
  });

  const { error } = schema.validate(event, { allowUnknown: true });

  if (error) {
    const validationError = new Error("Validation failed");
    validationError.name = "ValidationError";
    validationError.details = error.details;
    throw validationError;
  }
}

async function getRecords(conDB, startDateUTC, endDateUTC, channel) {
  try {
    let query = `
      SELECT 
        COUNT(*) AS totalSuggestions, 
        createdAt
      FROM AISuggestions
        WHERE createdAt BETWEEN ? AND ?
    `;
    
    let params = [startDateUTC, endDateUTC];
    
    if (channel && channel!='') {
      query += ` AND channel = ?`;
      params.push(channel);
      console.log('Channel filter applied:', channel);
    } else {
      console.log('No channel filter - showing all channels');
    }
    
    console.log('Final query:', query);
    console.log('Query params:', params);
    
    query += `
      GROUP BY createdAt
      ORDER BY createdAt DESC
    `;

    const results = await rds.getRecordFromRDS(conDB, query, params);
    return results;
  } catch (error) {
    console.error("Error fetching records:", error);
    throw error;
  }
}

function groupByDay(records, timezone) {
  const grouped = {};

  records.forEach(record => {
    const localDay = moment(record.createdAt).tz(timezone).format("dddd");
    const count = record.totalSuggestions;

    if (!grouped[localDay]) {
      grouped[localDay] = 0;
    }

    grouped[localDay] += count;
  });

  const daysOfWeek = [];
  for (let i = 1; i <= 7; i++) {
    const dayName = moment().tz(timezone).subtract(i, "days").format("dddd");
    daysOfWeek.push({
      day: dayName,
      count: grouped[dayName] || 0
    });
  }

  return daysOfWeek;
}
