const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;
exports.handler = async (event, context, callback) => {
  console.log("Event Body: ", event.body);
  const response = rds.response;
  try {
    // Validate request payload
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      queueIds: Joi.array().items(Joi.string().required()).min(1).required()
    }).unknown(true);
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

    const { error, value } = schema.validate({ ...requestBody, ...event.headers });
    if (error) {
      console.log('Invalid payload provided', error.details);
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    conDB = await rds.createConnectionwithDB(value.userid, true);

    // Execute both queries in parallel
    const [realTimeStats, historicalStats] = await Promise.all([
      getRealTimeStats(value.queueIds),
      getHistoricalStats(value.queueIds),
    ]);
    await rds.endConnection(conDB);

    const mergedStats = mergeStats(realTimeStats, historicalStats);
    // Prepare final response
    response.statusCode = 200;
    response.body = JSON.stringify(mergedStats);
    callback(null, response);
  } catch (err) {
    console.log('Error to get & merge stats.', { err, event });
    response.statusCode = err.statusCode ? err.statusCode : 500;
    response.body = JSON.stringify('Internal server error.');
    callback(null, response);
  }
}

// Fetch Real-Time Queue Statistics
async function getRealTimeStats(queueIds) {
  try {
    const query = `
        SELECT 
            QSR.QueueId, 
            QD.QueueName, 
            MAX(QSR.AgentsAvailable) AS AgentsAvailable, 
            MAX(QSR.AgentsNonProductive) AS AgentsNonProductive, 
            MAX(QSR.OldestContactAge) AS OldestContactAge,
            SUM(QSR.ContactsInQueue) AS ContactsInQueue,        
            MAX(QSR.AgentsOnContact) AS AgentsOnContact
        FROM Queue_Stats_Realtime QSR
        JOIN Queue_Detail QD ON QSR.QueueId = QD.QueueId
        WHERE QSR.QueueId IN (?)
        GROUP BY QSR.QueueId, QD.QueueName`;
    return await rds.getRecordFromRDS(conDB, query, [queueIds]);
  } catch (error) {
    console.log('Error to get realtime stats: ', {error, queueIds});
    throw error;
  }
}

// Fetch Historical Queue Statistics
async function getHistoricalStats(queueIds) {
  try {
    const query = `
        SELECT 
            QS.QueueId, 
            QD.QueueName, 
            SUM(QS.ContactsHandled) AS ContactsHandled,         
            SUM(QS.ContactsAbandoned) AS ContactsAbandoned,        
            SUM(QS.ContactsMissed) AS ContactsMissed
        FROM Queue_Stats QS
        JOIN Queue_Detail QD ON QS.QueueId = QD.QueueId
        WHERE QS.QueueId IN (?)
        GROUP BY QS.QueueId, QD.QueueName`;
    return await rds.getRecordFromRDS(conDB, query, [queueIds]);
  } catch (error) {
    console.log('Error to get historical stats: ', {error, queueIds});
    throw error;
  }
}

function mergeStats(realTimeStats, historicalStats) {
  try {
    // Default values for missing properties in both real-time and historical stats
    const defaultRealTime = {
      QueueId: null,
      QueueName: "",
      AgentsAvailable: 0,
      AgentsNonProductive: 0,
      OldestContactAge: 0,
      ContactsInQueue: 0,
      AgentsOnContact: 0,
    };

    const defaultHistorical = {
      ContactsHandled: 0,
      ContactsAbandoned: 0,
      ContactsMissed: 0,
    };

    // Create a map for historical stats by QueueId for efficient lookup
    const historicalStatsMap = historicalStats.reduce((map, item) => {
      map[item.QueueId] = { ...defaultHistorical, ...item };
      return map;
    }, {});

    // Merge stats ensuring defaults for both datasets
    return realTimeStats.map((realTimeItem) => {
      const realTimeWithDefaults = { ...defaultRealTime, ...realTimeItem };
      const historicalWithDefaults =
        historicalStatsMap[realTimeItem.QueueId] || defaultHistorical;

      return {
        ...realTimeWithDefaults,
        ...historicalWithDefaults,
      };
    });
  } catch (error) {
    console.log('Error to merge stats: ', {error, realTimeStats, historicalStats});
    throw error;
  }
}
