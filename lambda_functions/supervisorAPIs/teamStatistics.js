const rds = require("rds");
const moment = require('rds/node_modules/moment-timezone');

const buildUserQuery = (users) => {
  let sql = "Select UserId, UserName,Contacts, CurrentContactState,CurrentState,CurrentContactChannel,EventTimeStamp, RoutingProfileId from User_Event_Detail_Realtime  where UserId in (";
  const field = [];
  for (const item of users) {
    sql += '?,';
    field.push(item.UserId);
  }
  sql = sql.slice(0, -1);
  sql += ')';
  return { sql, field };
};

const filterSupervisorAgents = (users, securityProfiles, agentId) => {
  const myUser = users.find(r => r.UserId == agentId);
  if (myUser && getSecurityProfileName(securityProfiles, myUser.SecurityProfileIds) == 'Supervisor') {
    return users.filter(row => row.HierarchyLevel != 2);
  }
  return users;
};

const enrichUserWithState = (user, usersStateInfo, securityProfiles, timezone) => {
  const info = usersStateInfo.find(r => r.UserId == user.UserId);
  if (!info) return null;
  
  return {
    ...user,
    State: info?.CurrentContactState == "null" || info?.CurrentContactState == null ? info?.CurrentState : info?.CurrentContactState,
    CurrentStateTimestamp: getCurrentStateTimestamp(JSON.parse(info.Contacts), info.EventTimeStamp, timezone),
    contacts: JSON.parse(info.Contacts),
    Channel: info?.CurrentContactChannel ? info?.CurrentContactChannel.toLowerCase() : null,
    Avatar: info?.UserId + '_' + info?.UserName,
    UserType: getSecurityProfileName(securityProfiles, user.SecurityProfileIds),
    RoutingProfileId: info?.RoutingProfileId
  };
};

const buildTeamData = (users, usersStateInfo, securityProfiles, agentId, timezone) => {
  const filteredUsers = filterSupervisorAgents(users, securityProfiles, agentId);
  const team = [];
  
  filteredUsers.forEach(user => {
    const enrichedUser = enrichUserWithState(user, usersStateInfo, securityProfiles, timezone);
    if (enrichedUser) {
      team.push(enrichedUser);
    }
  });
  
  return team;
};

const processTeamStatistics = async (conDB, agentId) => {
  const timezone = await rds.getTimezone(conDB);
  const getid = `CALL RealtimeTeamReport(?)`;
  const field = [agentId];
  
  const users = await rds.getRecordFromRDS(conDB, getid, field);
  
  if (users[0].length === 0) {
    return { statusCode: 204, body: {body:[], message:"No data found"} };
  }
  
  const { sql, field: userFields } = buildUserQuery(users[0]);
  const usersStateInfo = await rds.getRecordFromRDS(conDB, sql, userFields);
  const securityProfiles = await getSecurityProfiles(conDB);
  
  const team = buildTeamData(users[0], usersStateInfo, securityProfiles, agentId, timezone);
  
  return { statusCode: 200, body: team };
};

const closeConnection = async (conDB) => {
  try {
    await rds.endConnection(conDB);
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
  }
};

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  const agentId = event["requestContext"]["authorizer"]["agentId"];
  console.log("Event Data:", {UserId, agentId});
  
  const response = rds.response;
  
  if (!agentId) {
    response.statusCode = 400;
    response.body = JSON.stringify({message:"Bad Request! User Not found"});
    callback(null, response);
    return;
  }
  
  let conDB = await rds.createConnectionwithDB(UserId, true);
  
  try {
    const result = await processTeamStatistics(conDB, agentId);
    response.statusCode = result.statusCode;
    response.body = JSON.stringify(result.body);
  } catch (e) {
    console.log('error', e);
    response.statusCode = 501;
    response.body = JSON.stringify({message:"Internal Server Error!"});
  } finally {
    await closeConnection(conDB);
    callback(null, response);
  }
};

async function getSecurityProfiles(conDB) {
  let securityProfiles = await rds.getRecordFromRDS(conDB, "SELECT * from SecurityProfileMappings", []);
  if (securityProfiles.length > 0) {
    return securityProfiles;
  }
  else return [];

}

function getSecurityProfileName(securityProfiles, ids) {
  ids = ids.split(',');
  let filteredArray = securityProfiles.filter(obj => ids.includes(obj.SecurityProfileId));
  filteredArray = filteredArray.map(function(profile) { return profile.OmningageRole });
  if (filteredArray.includes('Supervisor'))
    return 'Supervisor';
  else return 'Agent';

}

const getCurrentStateTimestamp = (contacts, eventTimeStamp, timezone) => {
  if (contacts?.length) {
    return contacts.reduce((oldest, entry) => {
      return new Date(entry.StartTimestampUTC) < new Date(oldest.StartTimestampUTC) ? entry : oldest;
    }).StartTimestampUTC;
  } else {
    const eventDate = moment.utc(eventTimeStamp).format("YYYY-MM-DD HH:mm:ss");
    const utcTime = moment.tz(eventDate, timezone).utc().toISOString();
    return utcTime;
  }
};