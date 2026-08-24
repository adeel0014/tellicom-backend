const rds = require("rds");
const moment = require("rds/node_modules/moment");

exports.handler = async (event, context, callback) => {
  let conDB;
  let response = rds.response;
  try {
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    const userId = event.headers.userid || event.headers.Userid;

    let ahtData = null;
    const timezone = getCustomerTimezone(event.queryStringParameters.timezone);

    ahtData = await getAvgAHTFromRedis(timezone, agentId);
    if (!ahtData) {
      conDB = await rds.createConnectionwithDB(userId, true);

      ahtData = await getAvgHandleTime(conDB, timezone, agentId);
      await rds.endConnection(conDB);

      await updateCache(ahtData, agentId, timezone);
    }

    if (!ahtData || ahtData == 0) {
      response.statusCode = 200;
      response.body = JSON.stringify({ message: "No data found" });
      callback(null, response);
    }
    else {
      const finalResponse = {
        AHT: ahtData
      }
      response.statusCode = 200;
      response.body = JSON.stringify(finalResponse);
      callback(null, response);
    }
  }
  catch (error) {
    console.log("Error while getting AHT:", { error, event: event.headers });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};

async function getAvgHandleTime(conDB, timezone, agentId) {
  try {
    let obj = 0;

    const formattedTime = await formatTimezone(timezone, new Date());

    const queryForAht = `SELECT
      ROUND(AVG(subquery.AvgTime), 2) AS CollectiveAvgTime,
      subquery.EmailAvgTime,
      subquery.VoiceAvgTime,
      subquery.ChatAvgTime,
      subquery.TwitterAvgTime,
      subquery.SMSAvgTime,
      subquery.totalTime
    FROM (
      SELECT
        COALESCE(ROUND(AVG(CASE WHEN InitiationMethod = 'INBOUND' AND Channel = 'EMAIL' THEN COALESCE(CustomerHoldDuration, 0) + COALESCE(ACW, 0)
          + COALESCE(AgentInteractionDuration, 0) END), 2), 0) AS EmailAvgTime,
        COALESCE(ROUND(AVG(CASE WHEN Channel = 'VOICE' THEN COALESCE(CustomerHoldDuration, 0) + COALESCE(ACW, 0)
          + COALESCE(AgentInteractionDuration, 0) END), 2), 0) AS VoiceAvgTime,
        COALESCE(ROUND(AVG(CASE WHEN Channel IN ('CHAT', 'WEB', 'WHATSAPP', 'FACEBOOK', 'MOBILE') THEN COALESCE(CustomerHoldDuration, 0)
          + COALESCE(ACW, 0) + COALESCE(AgentInteractionDuration, 0) END), 2), 0) AS ChatAvgTime,
        COALESCE(ROUND(AVG(CASE WHEN Channel = 'TWITTER' THEN COALESCE(CustomerHoldDuration, 0) + COALESCE(ACW, 0)
          + COALESCE(AgentInteractionDuration, 0) END), 2), 0) AS TwitterAvgTime,
        COALESCE(ROUND(AVG(CASE WHEN Channel = 'SMS' THEN COALESCE(CustomerHoldDuration, 0) + COALESCE(ACW, 0)
          + COALESCE(AgentInteractionDuration, 0) END), 2), 0) AS SMSAvgTime,
        MAX(COALESCE(CustomerHoldDuration, 0) + COALESCE(ACW, 0) + COALESCE(AgentInteractionDuration, 0)) AS totalTime,
        COALESCE(ROUND(AVG(COALESCE(CustomerHoldDuration, 0) + COALESCE(ACW, 0) + COALESCE(AgentInteractionDuration, 0)), 2), 0) AS AvgTime
      FROM Call_Detail
      WHERE InitiationTimestamp >= ?
        AND UserId = ?
    ) AS subquery;`;

    const resultOfAht = await rds.getRecordFromRDS(conDB, queryForAht, [formattedTime, agentId]);
    if (resultOfAht.length > 0) {
      obj = {
        MaxTime: Math.round(Number(resultOfAht[0].totalTime)),
        VoiceAvg: resultOfAht[0].VoiceAvgTime,
        ChatAvgTime: resultOfAht[0].ChatAvgTime,
        EmailAvgTime: resultOfAht[0].EmailAvgTime,
        TwitterAvgTime: resultOfAht[0].TwitterAvgTime,
        SMSAvgTime: resultOfAht[0].SMSAvgTime,
        Avg: resultOfAht[0].CollectiveAvgTime
      };
    }
    else {
      obj = null;
    }
    return obj;
  } catch (error) {
    console.log("Error while getting AHT from DB:", { error, timezone, agentId })
    await rds.endConnection(conDB);
    throw new Error;
  }
}

async function formatTimezone(timezone, datetime) {
  try {
    if (datetime == null) {
      return null;
    }
    datetime = moment(datetime).tz(timezone).format();
    let date = datetime.split('T')[0];

    datetime = date + ' 00:00:00';
    return datetime;
  }
  catch (error) {
    console.log("Error while formatting the timezone:", { error, timezone, datetime });
    return null;
  }
}

async function getAvgAHTFromRedis(timezone, agentId) {
  let client = null;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    const redisKey = `${agentId}_AHT`;
    let redisAHT = await client.get(redisKey);
    await client.quit();
    if (redisAHT) {
      redisAHT = JSON.parse(redisAHT);
    }
    return redisAHT;
  } catch (error) {
    console.log("Error while getting AHT from Cache: ", { error, timezone, agentId, cacheURL });
    if (client) {
      await client.quit();
    }
    throw new Error;
  }
}

async function updateCache(data, agentId, timezone) {
  let client;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    if (!client) return;
    const redisKey = `${agentId}_AHT`;
    await client.set(redisKey, JSON.stringify(data));

    const EXPIRY_IN_SECONDS = getExpiry(timezone);
    await client.expire(redisKey, EXPIRY_IN_SECONDS);

    await client.quit();
  }
  catch (error) {
    console.log("Error occurred while updating AHT in cache: ", { error, cacheURL, data, agentId, timezone });
    if (client) {
      await client.quit();
    }
    throw new Error;
  }
}

function getExpiry(timezone) {
  const currentTime = moment().tz(timezone);
  const startOfNextDay = currentTime.clone().add(1, 'day').startOf('day');
  const durationInSeconds = startOfNextDay.diff(currentTime, 'seconds');
  return durationInSeconds;
}

function getCustomerTimezone(time) {
  let timezone = time.split('-')[1].trim();
  return timezone;
}
