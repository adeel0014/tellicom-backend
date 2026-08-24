const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

let conDB;
exports.handler = async function (event, context, callback) {
  context.callbackWaitsForEmptyEventLoop = false;
  try {
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      timeInterval: Joi.string()
        .valid("today", "yesterday", "3days", "week")
        .default("today"),
      timezone: Joi.string().required(),  
      filters: Joi.object({
        channels: Joi.array().items(Joi.string()).optional(),
        initiationMethods: Joi.array().items(Joi.string()).optional(),
        queues: Joi.array().items(Joi.string()).optional(),
      }).optional(),
      page: Joi.number().integer().min(1).default(1),
      limit: Joi.number().integer().valid(10, 25, 50).default(50),
    }).unknown(true);

    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...event.headers, ...requestBody });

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

    const offset = (value.page - 1) * value.limit;
    conDB = await rds.createConnectionwithDB(value.userid, true);

    const { startDate, endDate } =  getDateRange(value.timeInterval, value.timezone);
    const agentId = event["requestContext"]["authorizer"]["agentId"];

    let countQuery = `
      SELECT COUNT(d.ContactId) AS total 
      FROM Call_Detail d
      WHERE d.UserId = ? AND d.InitiationTimestamp BETWEEN ? AND ?`;
    let dataQuery = `
      SELECT
        d.ContactId, d.InitiationTimestamp, d.ContactAddress, d.InitiationMethod,
        d.QueueId, d.QueueName, d.DNIS, d.ThreadId, d.RecordingId,
        d.ConnectedToAgentTimestamp, d.RoutingProfileName, d.DisconnectReason,
        d.Feedback, d.QueueDuration, e.Deleted, d.Channel, d.SubType,
        d.AgentInteractionDuration, d.CustomerHoldDuration, d.ACW, d.UserId,
        d.EmailSubject as EmailContactSubject
      FROM Call_Detail d
      LEFT OUTER JOIN Email_Thread e ON d.ThreadId = e.ThreadId
      WHERE d.UserId = ? AND d.InitiationTimestamp BETWEEN ? AND ?`;

    const queryParams = [agentId, startDate, endDate];

    if (value.filters?.initiationMethods) {
      countQuery += ` AND d.InitiationMethod IN (?)`;
      dataQuery += ` AND d.InitiationMethod IN (?)`;
      queryParams.push(value.filters.initiationMethods);
    }
    if (value.filters?.queues) {
      countQuery += ` AND d.QueueId IN (?)`;
      dataQuery += ` AND d.QueueId IN (?)`;
      queryParams.push(value.filters.queues);
    }
    if (value.filters?.channels) {
      countQuery += ` AND d.Channel IN (?)`;
      dataQuery += ` AND d.Channel IN (?)`;
      queryParams.push(value.filters.channels);
    }
    const countQueryParams = [...queryParams];
    dataQuery += ` ORDER BY d.InitiationTimestamp DESC LIMIT ? OFFSET ?`;
    queryParams.push(value.limit, offset);

    const [countResult, data] = await Promise.all([
      rds.getRecordFromRDS(conDB, countQuery, countQueryParams),
      rds.getRecordFromRDS(conDB, dataQuery, queryParams)
    ]);

    const total = countResult[0]?.total || 0;
    const totalPages = Math.ceil(total / value.limit);

    const emailItems = [];
    const threadStatuses = await Promise.all(
      data
        .filter((item, index) => {
          if (item.Channel === "EMAIL") {
            emailItems.push(index);
            return true;
          }
          return false;
        })
        .map(item =>
          rds.getRecordFromRDS(conDB, "SELECT IsActive FROM Email_Thread WHERE ThreadId = ?", [item.ThreadId])
        )
    );

    const recentActivities = await getAgentNames(conDB, data);
    emailItems.forEach((emailIndex, statusIndex) => {
      recentActivities[emailIndex].ActiveStatus = threadStatuses[statusIndex]?.[0]?.IsActive || null;
    });

    await rds.endConnection(conDB);

    const VoiceActivities = recentActivities.map(item => ({
      ContactId: item.ContactId,
      StartTime: item.InitiationTimestamp,
      Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
      Address: item.Channel === "FACEBOOK" ? item.DNIS : item.ContactAddress,
      Disposition: item.DisconnectReason,
      Queue: item.QueueName,
      QueueId: item.QueueId,
      Channel: item.Channel,
      InitiationMethod: item.InitiationMethod,
      ThreadId: item.ThreadId,
      ActiveStatus: item.ActiveStatus,
      UserName: `${item.FirstName} ${item.LastName}`,
      RoutingProfileName: item.RoutingProfileName,
      EmailThreadDeleted: item.Deleted,
      Feedback: item.Feedback === "null" ? null : item.Feedback,
      DNIS: item.DNIS,
      waitTime: item.QueueDuration,
      RecordingId: item.RecordingId,
      ConnectedToAgentTimestamp: item.ConnectedToAgentTimestamp,
      SubType: item.SubType,
      EmailContactSubject: item.EmailContactSubject,
    }));

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Recent activities retrieved successfully.",
      {
        page: value.page,
        limit: value.limit,
        total,
        totalPages, 
        records: VoiceActivities,
      }
    );
  } catch (error) {
    console.error("Error retrieving activities:", { error, userId: event.headers?.userid || null, eventBody: event.body });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR,
      "Internal server error."
    );
  }
};

const getDateRange =  (timeInterval, timezone) => {
  const now = moment().tz(timezone); 
  let startDate; 
  let endDate;

  switch (timeInterval) {
    case "today":
      startDate = now.clone().startOf("day");
      endDate = now;
      break;

    case "yesterday":
      startDate = now.clone().subtract(1, "days").startOf("day");
      endDate = now.clone().subtract(1, "days").endOf("day");
      break;

    case "3days":
      startDate = now.clone().subtract(2, "days").startOf("day");
      endDate = now;
      break;

    case "week":
      startDate = now.clone().subtract(6, "days").startOf("day");
      endDate = now;
      break;

    default:
      throw new Error("Invalid Time Interval value");
  }

  return {
    startDate: startDate.format("YYYY-MM-DD HH:mm:ss"),
    endDate: endDate.format("YYYY-MM-DD HH:mm:ss"),
  };
};

const getAgentNames = async (conDB, interactions) => {
  const userIds = interactions.map(item => item.UserId);
  const query = "SELECT UserId, FirstName, LastName FROM Users WHERE FIND_IN_SET(UserId, ?)";
  const users = await rds.getRecordFromRDS(conDB, query, [userIds.join(",")]);
  return interactions.map(item => {
    const user = users.find(u => u.UserId === item.UserId);
    if (user) {
      item.FirstName = user.FirstName;
      item.LastName = user.LastName;
    }
    return item;
  });
};

