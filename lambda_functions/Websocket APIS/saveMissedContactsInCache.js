const rds = require("rds");
const moment = require("rds/node_modules/moment");

exports.handler = async (event, context, callback) => {
  // TODO implement
  console.log({ event });
  let response = rds.response;
  try {

    const body = JSON.parse(event.body);
    const userId = body.userid;
    const data = body.data;
    console.log({ data });
    const conDB = await rds.createConnectionwithDB(userId, true);
    const agentId = await getAgentId(conDB, data.agentName);
    let timezone = await rds.getTimezone(conDB);
    await rds.endConnection(conDB);

    let formatedTime = await rds.formatTimezone(timezone, new Date());
    await updateContactStatsRedis(agentId, formatedTime, data);
    response.statusCode = 200;
    response.body = JSON.stringify({ status: 200, message: "Contact Stats for missed contacts updated successfully" });
    callback(null, response);

  }
  catch (error) {
    console.log("Error Occurred", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    console.log("RESPONSE IN CATCH", response);
    callback(null, response);
  }
};
async function getAgentId(conDB, agentName) {
  const queryToGetData = `SELECT UserId FROM Users WHERE UserName  = ?`;
  const result = await rds.getRecordFromRDS(conDB, queryToGetData, agentName);
  console.log("agentId: ", result);
  return result[0].UserId;
}

async function updateContactStatsRedis(agentId, formatedTime, data) {
  let client = null;
  try {
    const date = moment(formatedTime).format("YYYY-MM-DD");

    client = await rds.getCacheConnection();
    const redisKey = `${agentId}_ContactStatsWidget`;
    let redisContactStats = await getUserContactStatsInfo(client, redisKey);
    redisContactStats = JSON.parse(redisContactStats);
    let channel = data.channel.toUpperCase();
    if (['WEB', 'FACEBOOK', 'WHATSAPP'].includes(channel)) {
      channel = 'CHAT';
    }

    if (redisContactStats == null) {
      redisContactStats = {};
      redisContactStats["Date"] = `${date}`;
      redisContactStats[channel] = {
        "Handled": 0,
        "Transferred": 0,
        "Conference": 0,
        "Missed": 1
      };
      console.log("inserting value in redis ", redisContactStats);
    }
    else {
      console.log("value from redis: ", redisContactStats);
      const DEFAULT_CHANNEL_STATS = {
        Handled: 0,
        Transferred: 0,
        Conference: 0,
        Missed: 0
      };
      if (redisContactStats.Date && `${date}` == redisContactStats.Date) {
        console.log("dates match");
        const updatedObject = {
          ...redisContactStats,
          [channel]: {
            ...DEFAULT_CHANNEL_STATS,
            ...redisContactStats[channel],
            Missed: (redisContactStats[channel]?.Missed || 0) + 1
          }
        };
        redisContactStats = updatedObject;
      }
      else {
        console.log("dates don't match ", date);
        redisContactStats = {};
        redisContactStats["Date"] = `${date}`;
        redisContactStats[channel] = {
          "Handled": 0,
          "Transferred": 0,
          "Conference": 0,
          "Missed": 1
        };
        console.log("Updating value in redis ", redisContactStats);
      }
    }
    await client.set(redisKey, JSON.stringify(redisContactStats));

    await client.quit();
  }
  catch (err) {
    console.log("Error occurred while connecting to redis: ", err);
    if (client != null) {
      await client.quit();
    }
    // need next iff we want to make sure if there's an issue in dumping data in redis we need to fix it
    if (err.code != 'ERR_INVALID_URL') {
      const response = {};
      response.statusCode = err.code;
      response.body = JSON.stringify(err);
      throw new Error(response);
    }

  }
}
async function getUserContactStatsInfo(redis, key) {
  let resp = await redis.get(key);
  return resp;
}