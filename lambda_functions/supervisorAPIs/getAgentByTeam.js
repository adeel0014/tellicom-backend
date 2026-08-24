const rds = require('rds');

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const Response = rds.response;
  
  // Validate input
  const UserName = event.queryStringParameters.username;
  if (!UserName) {
    return sendResponse(callback, Response, 400, "Bad Request");
  }
  
  try {
    const UserId = event.headers.userid || event.headers.Userid;
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    const usersDetails = await getTeamStats(UserName, UserId, agentId);
    console.log({ usersDetails });
    
    const stats = usersDetails.redisData 
      ? buildStatsFromRedis(usersDetails)
      : buildStatsFromDB(usersDetails);
    
    sendResponse(callback, Response, 200, stats);
  } catch (err) {
    console.log('error in handler : ', err);
    sendResponse(callback, Response, 501, "Internal Server Error");
  }
};

// Build response and invoke callback
function sendResponse(callback, Response, statusCode, body) {
  Response.statusCode = statusCode;
  Response.body = typeof body === 'string' ? body : JSON.stringify(body);
  callback(null, Response);
}

// Build stats from Redis data
function buildStatsFromRedis(usersDetails) {
  return [{
    Available: usersDetails.AvailableCount,
    Offline: usersDetails.OfflineCount,
    Busy: usersDetails.BusyCount,
    Not_Ready: usersDetails.NotReadyCount,
    Missed: 0,
    Wrapup: 0,
    LoggedIn: usersDetails.LoggedInCount,
  }];
}

// Build stats from DB data
function buildStatsFromDB(usersDetails) {
  if (!usersDetails.length) return [];
  
  const uniqueUsers = deduplicateUsers(usersDetails);
  const counters = calculateCounters(uniqueUsers);
  
  return [{
    Available: counters.Available,
    Offline: counters.Offline,
    Busy: counters.Busy,
    Not_Ready: counters.NotReady,
    Missed: counters.Missed,
    Wrapup: 0,
    LoggedIn: counters.LoggedIn,
  }];
}

// Remove duplicate users, keep first occurrence
function deduplicateUsers(usersDetails) {
  const modified = {};
  usersDetails.forEach((r) => {
    if (!modified[r.UserId]) {
      modified[r.UserId] = r;
    }
  });
  console.log("ModifiedObj:", modified);
  return Object.values(modified);
}

// Calculate all counters from user states
function calculateCounters(users) {
  const counters = { Available: 0, Offline: 0, Busy: 0, NotReady: 0, Missed: 0, LoggedIn: 0 };
  
  users.forEach(user => {
    console.log(user);
    updateStateCounters(counters, user);
    updateContactStateCounters(counters, user);
  });
  
  return counters;
}

// Update counters based on user's current state
function updateStateCounters(counters, user) {
  if (user.CurrentState === "Available") {
    counters.Available++;
    counters.LoggedIn++;
  } else if (user.CurrentState === "Offline") {
    counters.Offline++;
  } else {
    counters.NotReady++;
    counters.LoggedIn++;
  }
}

// Update counters based on contact state (overrides)
function updateContactStateCounters(counters, user) {
  if (user.CurrentState !== "Available") return;
  
  if (user.CurrentContactState === "MISSED") {
    counters.Missed++;
    counters.NotReady++;
    counters.Available--;
  } else if (user.CurrentContactState === "CONNECTED" || user.CurrentContactState === "CONNECTED_ONHOLD") {
    counters.Busy++;
    counters.Available--;
  }
}

async function getTeamStats(UserName, UserId, agentId) {
  let redisClient, conDB;
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    
    // Try Redis first
    const redisStats = await fetchFromRedis(redisClient, agentId);
    if (redisStats) return redisStats;
    
    // Fallback to DB
    conDB = await rds.createConnectionwithDB(UserId, true, 'IQ');
    const dbResult = await fetchFromDB(conDB, UserName);
    
    // Cache team IDs for next time
    if (dbResult.length && redisClient) {
      await cacheTeamIds(redisClient, agentId, dbResult);
    }
    
    return dbResult;
  } catch (err) {
    console.log('error in getTeamStats : ', err);
    return [];
  } finally {
    await cleanupConnections(redisClient, conDB);
  }
}

// Fetch team stats from Redis cache
async function fetchFromRedis(redisClient, agentId) {
  if (!redisClient) return null;
  
  const team = await redisClient.get(`${agentId}_team`);
  console.log('team from redis : ', team);
  if (!team) return null;
  
  const teamIds = JSON.parse(team).filter(item => item !== null);
  if (!teamIds.length) return null;
  
  console.log('agent team returned from redis : ', teamIds);
  const teamStats = await fetchTeamStatsFromRedis(redisClient, teamIds);
  
  return buildRedisStatsResponse(teamStats);
}

// Fetch individual agent stats from Redis
async function fetchTeamStatsFromRedis(redisClient, teamIds) {
  const multi = redisClient.multi();
  teamIds.forEach(agent => multi.get(agent));
  const results = await multi.exec();
  
  return results.filter(value => value !== null).map(value => JSON.parse(value));
}

// Build response from Redis team stats
function buildRedisStatsResponse(teamStats) {
  console.log({ teamStats });
  
  const BusyCount = teamStats.filter(r => r?.state === 'Busy')?.length || 0;
  const NotReadyCount = teamStats.filter(r => r?.state === 'Not Ready')?.length || 0;
  const AvailableCount = teamStats.filter(r => r?.state === 'Available')?.length || 0;
  const OfflineCount = teamStats.filter(r => r?.state === 'Offline')?.length || 0;
  const LoggedInCount = AvailableCount + BusyCount + NotReadyCount;
  
  console.log({ BusyCount, AvailableCount, NotReadyCount, OfflineCount });
  
  return { redisData: true, BusyCount, NotReadyCount, AvailableCount, OfflineCount, LoggedInCount };
}

// Fetch team data from database
async function fetchFromDB(conDB, UserName) {
  const sql = `CALL TeamReports(?,?,?,?)`;
  const params = [UserName, 'AgentByTeam', null, null];
  const result = await rds.getRecordFromRDS(conDB, sql, params);
  
  return result ? result[0] : [];
}

// Cache team member IDs in Redis
async function cacheTeamIds(redisClient, agentId, dbResult) {
  const ids = JSON.stringify(dbResult.map(r => r.UserId));
  console.log("setting team memebers in cache");
  await redisClient.set(agentId + '_team', ids);
}

// Close Redis and DB connections
async function cleanupConnections(redisClient, conDB) {
  if (redisClient) {
    await redisClient.quit();
  }
  if (conDB) {
    console.log("Ending DB Connection Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  }
}