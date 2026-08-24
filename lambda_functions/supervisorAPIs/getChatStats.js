const rds = require("rds");
const Joi = require("rds/node_modules/joi");

let conDB;

exports.handler = async (event, context, callback) => {
  console.log("Received event:", JSON.stringify(event));

  try {
    // Define Joi schema for validation
    const schema = Joi.object({
      userid: Joi.string().required(),
      queueIds: Joi.array().items(Joi.string().uuid()).min(1).required(),
    }).unknown(true);

    // Parse the event body and headers
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const headers = event.headers;
    const { error, value } = schema.validate({ ...headers, ...requestBody });

    // If validation fails, return error response
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid input data.",
        error.details
      );
    }

    // Establish connection to the database
    conDB = await rds.createConnectionwithDB(value.userid, true);

    // SQL queries for fetching real-time and historical metrics
    const realtimeStatsQuery = `
      SELECT SUM(SlotsActive) AS TotalSlotsActive, SUM(SlotsAvailable) AS TotalSlotsAvailable 
      FROM Queue_Stats_Realtime 
      WHERE QueueId IN (?) AND Channel = 'CHAT'`;
    const historicalStatsQuery = `
      SELECT ContactsHandled AS TotalContactsHandled, 
            Contacts_Agent_Hung_Up_First AS TotalContactsAgentHungUpFirst, 
            AverageGreetingTimeAgent AS AvgGreetingTimeAgent, 
            AverageResolutionTime AS AvgResolutionTime 
      FROM Queue_Stats 
      WHERE QueueId IN (?) AND Channel = 'CHAT'`;

    // Fetch both real-time and historical data in parallel
    const [realtimeMetrics, historicalMetrics] = await Promise.all([
      rds.getRecordFromRDS(conDB, realtimeStatsQuery, [value.queueIds]),
      rds.getRecordFromRDS(conDB, historicalStatsQuery, [value.queueIds]),
    ]);

    // End the DB connection
    await rds.endConnection(conDB);

    // Safely extract metrics
    const totalSlotsActive = Number(realtimeMetrics?.[0]?.TotalSlotsActive ?? 0);
    const totalSlotsAvailable = Number(realtimeMetrics?.[0]?.TotalSlotsAvailable ?? 0);
    const totalSlots = totalSlotsActive + totalSlotsAvailable;

    const load = totalSlots > 0 ? ((totalSlotsActive / totalSlots) * 100).toFixed(2) : 0;


    let totalContactsHandled = 0;
    let totalHandleTimeGreeting = 0;
    let totalHandleTimeResolution = 0;
    

    historicalMetrics.forEach((queue) => {
      const handledContacts = Number(queue?.TotalContactsHandled || 0);
      const avgGreetingTime = Number(queue?.AvgGreetingTimeAgent || 0);
      const avgResolutionTime = Number(queue?.AvgResolutionTime || 0) ;
      totalContactsHandled += handledContacts;

      // Sum total handle times for greeting and resolution
      totalHandleTimeGreeting += handledContacts * avgGreetingTime;
      totalHandleTimeResolution += handledContacts * avgResolutionTime;
    });

    // Calculate averages
    const avgGreetingTime = totalContactsHandled > 0
    ? (totalHandleTimeGreeting / totalContactsHandled).toFixed(2)
    : 0;

    const avgResolutionTime = totalContactsHandled > 0
    ? (totalHandleTimeResolution / totalContactsHandled).toFixed(2)
    : 0;


    // Prepare the final chat stats response
    const chatStats = {
      load: Number(load),
      assigned: totalSlotsActive,
      handled: totalContactsHandled,
      firstResponseTime: Number(avgGreetingTime),
      avgResolutionTime: Number(avgResolutionTime),
    };


    console.log("Final Chat Stats:", chatStats);

    // Send a success response with the chat stats
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Chat stats fetched successfully.",
      chatStats
    );

  } catch (err) {
    console.error("Error fetching chat stats:", err);

    // Return an error response
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR,
      "Internal server error."
    );
  }
};
