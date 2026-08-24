const rds = require("rds");
let conDB;

exports.handler = async (event, context, callback) => {
  try {
    const UserId = event.headers.userid || event.headers.Userid;
    let response = rds.response;
    const agentId = event["requestContext"]["authorizer"]["agentId"];

    conDB = await rds.createConnectionwithDB(UserId, true);
    const queues = await getSupervisorQueues(agentId);
    if (queues?.length) {
      const queueIds = queues.map(q => q.QueueId);
      const [queueStats, queueRealtimeStats, queueStatsAll] = await getQueueStats(queueIds);
      await rds.endConnection(conDB);

      const aggregatedQueueStats = calculateAggregatedQueueStats(queueStatsAll);
      const mergedQueueStats = mergeQueueStats(queueStats, queueRealtimeStats, aggregatedQueueStats);

      response.statusCode = 200;
      response.body = JSON.stringify(mergedQueueStats);
      callback(null, response);
    } else {
      console.log('No Queues found against agent: ', agentId);
      await rds.endConnection(conDB);
      response.statusCode = 404;
      response.body = 'Queues not found';
      callback(null, response);
    }
  } catch (err) {
    console.log("Error to get queue stats", {err, event});
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }

};


const getQueueStats= async (queueIds) => {
  try {
    const queueStatsGroupedQuery = `
   SELECT 
  QD.QueueId,
  QD.QueueName,
  SUM(COALESCE(CAST(QS.ContactsHandled AS SIGNED), 0)) AS ContactsHandled,
  SUM(COALESCE(CAST(QS.ContactsAbandoned AS SIGNED), 0)) AS ContactsAbandoned,
  SUM(COALESCE(CAST(QS.ContactsMissed AS SIGNED), 0)) AS ContactsMissed,
  SUM(COALESCE(CAST(QS.ContactsHandledIncoming AS SIGNED), 0)) AS ContactsHandledIncoming,
  SUM(COALESCE(CAST(QS.ContactsHandledOutbound AS SIGNED), 0)) AS ContactsHandledOutbound,
  SUM(COALESCE(CAST(QS.API_Contacts_Handled_Inbound AS SIGNED), 0)) AS API_Contacts_Handled_Inbound,
  SUM(COALESCE(CAST(QS.API_Contacts_Handled_Outbound AS SIGNED), 0)) AS API_Contacts_Handled_Outbound,
  SUM(COALESCE(CAST(QS.CallbackContactsHandled AS SIGNED), 0)) AS CallbackContactsHandled,
  SUM(COALESCE(CAST(QS.QueueAnswerTime AS SIGNED), 0)) AS QueueAnswerTime,
  SUM(COALESCE(CAST(QS.AvgAbandonTime AS SIGNED), 0)) AS AvgAbandonTime,
  SUM(COALESCE(CAST(QS.AvgHoldTime AS SIGNED), 0)) AS AvgHoldTime,
  SUM(COALESCE(CAST(QS.AvgHandleTime AS SIGNED), 0)) AS AvgHandleTime
FROM Queue_Stats QS
JOIN Queue_Detail QD ON QD.QueueId = QS.QueueId
WHERE QS.QueueId IN (?)
GROUP BY QD.QueueId;
  `;

    const queueRealtimeStatsGroupedQuery = `
    SELECT 
    QD.QueueId,
    QD.QueueName,
    MAX(COALESCE(CAST(QSR.AgentsAvailable AS SIGNED), 0)) AS AgentsAvailable,
    MAX(COALESCE(CAST(QSR.AgentsOnContact AS SIGNED), 0)) AS AgentsOnContact,
    MAX(COALESCE(CAST(QSR.AgentsOnline AS SIGNED), 0)) AS AgentsOnline,
    MAX(COALESCE(CAST(QSR.AgentsNonProductive AS SIGNED), 0)) AS AgentsNonProductive,
    MAX(COALESCE(CAST(QSR.OldestContactAge AS SIGNED), 0)) AS OldestContactAge,
    SUM(COALESCE(CAST(QSR.ContactsInQueue AS SIGNED), 0)) AS ContactsInQueue
FROM Queue_Stats_Realtime QSR
JOIN Queue_Detail QD ON QSR.QueueId = QD.QueueId
WHERE QSR.QueueId IN (?)
GROUP BY QD.QueueId;
  `;

    const allQueStats = `
    SELECT QueueId, ContactsHandled, ContactsAbandoned, AvgAbandonTime, 
    AvgHandleTime, QueueAnswerTime, AvgHoldTime, ContactsQueued, SLA20, SLA30, SLA60, SLA120, SLA180
    FROM Queue_Stats
    WHERE QueueId IN (?)`;
    // Execute both queries in parallel
    return await Promise.all([
      rds.getRecordFromRDS(conDB, queueStatsGroupedQuery, [queueIds]),
      rds.getRecordFromRDS(conDB, queueRealtimeStatsGroupedQuery, [queueIds]),
      rds.getRecordFromRDS(conDB, allQueStats, [queueIds])
    ]);
  } catch (err){
    console.log('Error to get queue stats from DB.', err);
    throw err;
  }
};

const calculateAggregatedQueueStats = (queueStats) => {
  // Initialize aggregated stats
  const aggregatedStats = [];

  queueStats.forEach((stat) => {
    const { QueueId } = stat;

    // Check if this QueueId already exists in the aggregatedStats array
    let aggStats = aggregatedStats.find(item => item.QueueId === QueueId);

    // If it doesn't exist, initialize its structure
    if (!aggStats) {
      aggStats = {
        QueueId, // Embed QueueId in the object itself
        totalContactsHandled: 0,
        totalContactsAbandoned: 0,
        totalContactsQueued: 0,
        totalAbandonTime: 0,
        totalHandleTime: 0,
        totalAnswerTime: 0,
        totalHoldTime: 0,
        slaContacts: { 20: 0, 30: 0, 60: 0, 120: 0, 180: 0 }
      };
      aggregatedStats.push(aggStats); // Add the new aggregated stats object
    }

    // Aggregate stats
    aggStats.totalContactsHandled += stat.ContactsHandled || 0;
    aggStats.totalContactsAbandoned += stat.ContactsAbandoned || 0;
    aggStats.totalAbandonTime += (stat.ContactsAbandoned || 0) * (stat.AvgAbandonTime || 0);
    aggStats.totalHandleTime += (stat.ContactsHandled || 0) * (stat.AvgHandleTime || 0);
    aggStats.totalAnswerTime += (stat.ContactsHandled || 0) * (stat.QueueAnswerTime || 0);
    aggStats.totalHoldTime += (stat.ContactsHandled || 0) * (stat.AvgHoldTime || 0);
    aggStats.totalContactsQueued += stat.ContactsQueued || 0;

    // Aggregate SLA contacts
    const slaKeys = [20, 30, 60, 120, 180];
    slaKeys.forEach((key) => {
      const slaValue = stat[`SLA${key}`];
      if (slaValue !== "N/A") {
        aggStats.slaContacts[key] += parseFloat(slaValue) * (stat.ContactsQueued || 0);
      }
    });
  });

  // Calculate final weighted averages and SLA percentages
  return aggregatedStats.map(stats => {
    const { QueueId, totalContactsHandled, totalContactsAbandoned, totalContactsQueued, slaContacts } = stats;
    return {
      QueueId, // Embed QueueId in the final result object
      AverageAbandonTime: totalContactsAbandoned
        ? (Number(stats?.totalAbandonTime || 0) / totalContactsAbandoned).toFixed(2)
        : 0,
      AverageHandleTime: totalContactsHandled
        ? (Number(stats?.totalHandleTime || 0) / totalContactsHandled).toFixed(2)
        : 0,
      AverageAnswerTime: totalContactsHandled
        ? (Number(stats?.totalAnswerTime || 0) / totalContactsHandled).toFixed(2)
        : 0,
      AverageHoldTime: totalContactsHandled
        ? (Number(stats?.totalHoldTime || 0) / totalContactsHandled).toFixed(2)
        : 0,
      ...Object.fromEntries(
        [20, 30, 60, 120, 180].map((key) => [
          `SLA${key}`,
          totalContactsQueued
            ? Number((slaContacts[key] / totalContactsQueued).toFixed(2))
            : "N/A"
        ])
      )
    };
  });
};

const mergeQueueStats = (queueStats, queueRealtimeStats, queueStatsAll) => {
  // Helper function to initialize default stats
  const initializeDefaultStats = (queueId, queueName) => ({
    QueueId: queueId,
    QueueName: queueName || 'Unknown',
    ContactsHandled: 0,
    ContactsAbandoned: 0,
    ContactsMissed: 0,
    ContactsHandledIncoming: 0,
    ContactsHandledOutbound: 0,
    CallbackContactsHandled: 0,
    QueueAnswerTime: 0,
    AvgAbandonTime: 0,
    AvgHoldTime: 0,
    AvgHandleTime: 0,
    AgentsAvailable: 0,
    AgentsOnContact: 0,
    AgentsOnline: 0,
    AgentsNonProductive: 0,
    OldestContactAge: 0,
    ContactsInQueue: 0,
    ContactsQueued: 0,
    SLA20: 'N/A',
    SLA30: 'N/A',
    SLA60: 'N/A',
    SLA120: 'N/A',
    SLA180: 'N/A',
  });

  // Combine all unique QueueIds
  const queueMap = {};

  [queueStats, queueRealtimeStats, queueStatsAll].forEach((array) => {
    array.forEach((queue) => {
      if (!queueMap[queue.QueueId]) {
        queueMap[queue.QueueId] = initializeDefaultStats(queue.QueueId, queue.QueueName);
      }
    });
  });

  // Merge stats for each queueId
  queueStats.forEach((queue) => {
    Object.assign(queueMap[queue.QueueId], queue);
  });

  queueRealtimeStats.forEach((queue) => {
    Object.assign(queueMap[queue.QueueId], queue);
  });

  queueStatsAll.forEach((queue) => {
    Object.assign(queueMap[queue.QueueId], queue);
  });
  // Return merged stats as an array
  const stats = Object.values(queueMap);
  const transformedStats = [];
  for (const item of stats) {
    transformedStats.push({
      "QueueId": item.QueueId,
      "QueueName": item.QueueName,
      "Available": Number(item?.AgentsAvailable || 0),
      "OnlineAgents": Number(item?.AgentsOnline || 0),
      "NotReady": Number(item?.AgentsNonProductive || 0),
      "CallOfferred": Number(item?.ContactsAbandoned || 0) + Number(item?.ContactsHandled || 0),
      "CallsHandled": Number(item?.ContactsHandled || 0),
      "CallsInQueue": Number(item?.ContactsInQueue || 0),
      "CallsAbanoded": Number(item?.ContactsAbandoned || 0),
      "CallMissed": Number(item?.ContactsMissed || 0),
      "LongestCallInQueue": Number(item?.OldestContactAge || 0),
      "AverageAbandonTime": Number(item?.AvgAbandonTime || 0)?.toFixed(2) ?? 0,
      "AverageHandleTime": Number(item?.AverageHandleTime || 0)?.toFixed(2) ?? 0,
      "AverageAnswerTime": Number(item?.AverageAnswerTime || 0)?.toFixed(2) ?? 0,
      "AverageHoldTime": Number(item?.AverageHoldTime || 0)?.toFixed(2) ?? 0,
      "SLA20": parseInt(item.SLA20) || 'N/A',
      "SLA30": parseInt(item.SLA30) || 'N/A',
      "SLA60": parseInt(item.SLA60) || 'N/A',
      "SLA120": parseInt(item.SLA120) || 'N/A',
      "SLA180": parseInt(item.SLA180) || 'N/A',
      "ContactsHandledIncoming": Number(item?.ContactsHandledIncoming || 0) + Number(item?.API_Contacts_Handled_Inbound || 0),
      "ContactsHandledOutbound": Number(item?.ContactsHandledOutbound || 0) + Number(item?.API_Contacts_Handled_Outbound || 0),
      "CallbackContactsHandled": Number(item?.CallbackContactsHandled || 0),
      "OnContact": item.AgentsOnContact,
    });
  }
  return transformedStats;
};

const getSupervisorQueues = async (agentId) => {
  let queues = null;
  let redisClient = null;
  const key = `${agentId}_queues`;
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    if (redisClient) {
      const agentQueuesInRedis = await redisClient.get(key);
      if (agentQueuesInRedis) {
        queues = JSON.parse(agentQueuesInRedis);
        console.log('data returned from redis : ', queues);
        if (Array.isArray(queues) && queues.length) {
          await redisClient.quit();
          return queues;
        }
      }
    }

    const expiryInSeconds = 60 * 60 * 8 ; // TTL for redis data (8 hours)
    const query = "Call GetSupervisorQueues(?)";
    queues = await rds.getRecordFromRDS(conDB, query, [agentId]);
    queues = queues[0];
    if (queues && redisClient) {
      await redisClient.set(key, JSON.stringify(queues));
      await redisClient.expire(key, expiryInSeconds);
      console.log('data stored in redis with key : ', key);
    }
    if(redisClient) {
      await redisClient.quit();
    }
    return queues;
  } catch (err) {
    console.log('Error in getSupervisorQueues() : ', err);
    if (redisClient) {
      await redisClient.quit();
    }
    throw err;
  }
}