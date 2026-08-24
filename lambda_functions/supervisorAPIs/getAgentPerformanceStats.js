const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
  try {
    // Extracting user details from request context
    const agentId = event["requestContext"]["authorizer"]["agentId"];

    // Define validation schema for incoming payload and headers
    const schema = Joi.object({
      userid: Joi.string().required(),
      agentSentiment: Joi.number().valid(1, 0, -1).default(null), // Valid values: 1, 0, -1
      customerSentiment: Joi.number().valid(1, 0, -1).default(null), // Valid values: 1, 0, -1
      agentIds: Joi.array().items(Joi.string()).min(1).max(50).optional().default(null), // Optional list of agent IDs
    }).unknown(true); // Allow additional properties not defined in schema

    // Parse and validate request body
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...body, ...event.headers });

    if (error) {
      // Return validation error response if payload or headers are invalid
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or headers provided.",
        error.details
      );
    }

    // Initialize database connection with user's details
    conDB = await rds.createConnectionwithDB(value.userid, true);

    // Determine agent IDs (either provided in payload or fetched from supervisor's team)
    let agentIds = value.agentIds || await getSupervisorTeam(agentId);

    if (!agentIds?.length) {
      // No agents found for the supervisor, return response
      console.log("No users found in supervisor's team.");
      await rds.endConnection(conDB);

      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "No agents found for the supervisor.",
        []
      );
    }

    // Construct the base query for agent statistics
    let statsQuery;
    if (value.agentSentiment !== null && value.customerSentiment !== null) {
      // Simplified query if both sentiments are provided, sentiment calculation is in the query conditions
      statsQuery = `SELECT UserId, AvgHandledTime, AvgACW, AgentOccupancy,
      ContactsHandled, MissedContacts FROM Agent_Stats WHERE UserId IN (${agentIds.map(() => "?").join(", ")})`;
    } else {
      // Full query including sentiment counts if filters are not provided, sentiment calculation is applied after db results
      statsQuery = `SELECT UserId, AvgHandledTime, AvgACW, AgentOccupancy,
      ContactsHandled, MissedContacts, AgentPositiveSentimentCount, AgentNegativeSentimentCount,
      AgentNeutralSentimentCount, CustomerPositiveSentimentCount, CustomerNegativeSentimentCount,
      CustomerNeutralSentimentCount FROM Agent_Stats WHERE UserId IN (${agentIds.map(() => "?").join(", ")})`;
    }
    const queryParams = [...agentIds];

    // Apply sentiment filters to the query if provided
    if (value.agentSentiment !== null) {
      statsQuery = applySentimentFilter(statsQuery, 'Agent', value.agentSentiment);
    }
    if (value.customerSentiment !== null) {
      statsQuery = applySentimentFilter(statsQuery, 'Customer', value.customerSentiment);
    }

    // Execute the query and retrieve statistics
    const agentPerformanceStats = await rds.getRecordFromRDS(conDB, statsQuery, queryParams);
    await rds.endConnection(conDB);

    // Process the retrieved statistics into the desired format
    const processedStats = agentPerformanceStats.map((stat) => {
      return {
        UserId: stat.UserId,
        AvgHandledTime: stat.AvgHandledTime,
        AvgACW: stat.AvgACW,
        AgentOccupancy: stat.AgentOccupancy,
        ContactsHandled: stat.ContactsHandled,
        MissedContacts: stat.MissedContacts,
        // If customer sentiment is part of filter then don't need to extract it
        AgentSentiment: value.agentSentiment !== null ? value.agentSentiment : calculateSentiment(
          stat?.AgentPositiveSentimentCount,
          stat?.AgentNegativeSentimentCount,
          stat?.AgentNeutralSentimentCount
        ),
        // If customer sentiment is part of filter then don't need to extract it
        CustomerSentiment: value.customerSentiment !== null ? value.customerSentiment : calculateSentiment(
          stat?.CustomerPositiveSentimentCount,
          stat?.CustomerNegativeSentimentCount,
          stat?.CustomerNeutralSentimentCount
        )
      };
    });

    // Return the processed statistics in the response
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Agent performance stats fetched successfully.",
      processedStats
    );

  } catch (error) {
    // Log the error and return an internal server error response
    console.error("Error in get agent performance stats", { eventBody: event.body, userId: event.headers.userid, error });

    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};

// Helper function to apply sentiment filters to the SQL query
const applySentimentFilter = (query, type, sentiment) => {
  if (sentiment === 0) { // Neutral sentiment
    return query + ` AND (${type}PositiveSentimentCount = ${type}NegativeSentimentCount 
        OR (${type}NeutralSentimentCount > ${type}PositiveSentimentCount 
        AND ${type}NeutralSentimentCount > ${type}NegativeSentimentCount))
        AND (${type}PositiveSentimentCount != 0 OR ${type}NeutralSentimentCount != 0 OR ${type}NegativeSentimentCount != 0)`;
  } else if (sentiment === 1) { // Positive sentiment
    return query + ` AND ${type}PositiveSentimentCount > ${type}NegativeSentimentCount 
        AND ${type}PositiveSentimentCount >= ${type}NeutralSentimentCount`;
  } else if (sentiment === -1) { // Negative sentiment
    return query + ` AND ${type}NegativeSentimentCount > ${type}PositiveSentimentCount 
        AND ${type}NegativeSentimentCount >= ${type}NeutralSentimentCount`;
  }
  return query;
};

// Helper function to fetch supervisor's team information from Redis or database
const getSupervisorTeam = async (agentId) => {
  let redisClient;
  try {
    let agentIds;
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    agentIds = await redisClient.get(`${agentId}_team`);

    if (!agentIds) {
      // If data is not in Redis, query the database for the supervisor's team
      const agentIdQuery = `CALL RealtimeTeamReport(?)`;
      let users = await rds.getRecordFromRDS(conDB, agentIdQuery, [agentId]);

      if (users && Array.isArray(users) && users.length && Array.isArray(users[0])) {
        users = users[0]; // Flatten to access user data
        agentIds = users.map((user) => user.UserId);
        const setAgentIds = JSON.stringify(agentIds);
        await redisClient.set(agentId + "_team", setAgentIds);
      }
    }

    await redisClient.quit();
    return typeof agentIds === "string" ? JSON.parse(agentIds) : agentIds;
  } catch (err) {
    console.error("Error in get supervisor team", { agentId, err });
    if (redisClient) {
      await redisClient.quit();
    }
  }
};

// Helper function to calculate sentiment indicator
const calculateSentiment = (positive = 0, negative = 0, neutral = 0) => {
  // Return null if all sentiment values are zero (no sentiment data).
  if ((positive === 0 && negative === 0 && neutral === 0) || (positive === null && negative === null && neutral === null)) return null;

  // Return 0 for neutral sentiment:
  // - If positive equals negative (tie), or
  // - If neutral is greater than both positive and negative.
  if (positive === negative || neutral > Math.max(positive, negative)) return 0;

  // Return 1 for positive sentiment if it dominates, otherwise return -1 for negative sentiment.
  return positive > negative ? 1 : -1;
};
