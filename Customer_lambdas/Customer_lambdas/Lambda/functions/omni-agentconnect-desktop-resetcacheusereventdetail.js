const rds = require("rds");

exports.handler = async function (event, context) {
  try {

    for (const record of event.Records) {
      let payload = JSON.parse(Buffer.from(record.kinesis.data, "base64").toString("ascii"));
      const eventsToProcess = ['STATE_CHANGE', 'LOGIN', 'LOGOUT'];
      try {
        if (eventsToProcess.includes(payload.EventType)) {
          console.log("Decoded payload:", JSON.stringify(payload));
          await processStreamData(payload, payload.EventType);
        }
      }
      catch (error) {
        console.log("Error while processing stream data:", {error, payload});
      }
    }
  }
  catch (error) {
    console.log("Error while processing request:", {error, event});
  }
};


function getAgentId(record) {
  return record.AgentARN.substring(record.AgentARN.lastIndexOf("/") + 1);
}

async function processStreamData(data, eventType) {
  try {
    const client = await  rds.createRedisConnection(process.env.cacheURL, process.env.secretName);
    if (client) {
      const agentId = await getAgentId(data);
      console.log("agentId:", agentId);
      switch (eventType) {
        case 'LOGIN':{ // Wrapped in a block to allow lexical declarations (e.g., const, let) to avoid scope issues in switch-case
          await client.del(`${agentId}_queues`);
          await client.del(`${agentId}_WeeklyPerformance`);
          await client.del(`${agentId}_WeeklySummary`);
          await client.del(`${agentId}_AgentStats`);
          let routingProfiles = await getSupervisorTeamInfo(data);
          let teamInfo = { routingProfiles };
          await client.set(`${agentId}_teamInfo`, JSON.stringify(teamInfo));
          await addAgentDetailsInCache(client, data, agentId);
          break;
        }
        case 'STATE_CHANGE': { // Wrapped in a block to allow lexical declarations (e.g., const, let) to avoid scope issues in switch-case
          const currentContactState = getContactState(data);
          if (currentContactState === 'MISSED') {
            const key = `${agentId}_ContactStatsWidget`;
            client.del(key);
          }
          await setAgentStateInCache(client, agentId, data);
          break;
        }  
        case 'LOGOUT':
          await client.del(`${agentId}_team`);
          break;
        default:
          break;
      }
      console.log("Closing Redis Connection");
      await client.quit();
    }
  } catch (error) {
    console.log("Error while updating Cache:", {error, data});
    throw error;
  }
}

function getHierarchyId(record) {
  let hierarchyId = '';
  let hierarchies = record.CurrentAgentSnapshot.Configuration.AgentHierarchyGroups;
  if (hierarchies.Level5) {
    hierarchyId = hierarchies.Level5.ARN.substring(hierarchies.Level5.ARN.lastIndexOf("/") + 1)
  }
  else if (hierarchies.Level4) {
    hierarchyId = hierarchies.Level4.ARN.substring(hierarchies.Level4.ARN.lastIndexOf("/") + 1)
  }
  else if (hierarchies.Level3) {
    hierarchyId = hierarchies.Level3.ARN.substring(hierarchies.Level3.ARN.lastIndexOf("/") + 1)
  }
  else if (hierarchies.Level2) {
    hierarchyId = hierarchies.Level2.ARN.substring(hierarchies.Level2.ARN.lastIndexOf("/") + 1)
  }
  else if (hierarchies.Level1) {
    hierarchyId = hierarchies.Level1.ARN.substring(hierarchies.Level1.ARN.lastIndexOf("/") + 1)
  }
  return hierarchyId;
}

async function getSupervisorTeamInfo(data) {
  try {
    let hierarchyId = getHierarchyId(data);
    const db_creds = await rds.getSecret(process.env.secretName);
    let con = await rds.createConnectionwithDB(JSON.parse(db_creds));
    let query = `SELECT Distinct RoutingProfileId from Users Where UserHierarchyGroupId 
    in(  SELECT HierarchyId from Hierarchy_Group where HierarchyId = ? OR ParentGroupId = ?);`
    const result = await rds.getRecordFromRDS(con, query, [hierarchyId, hierarchyId]);
    let rids = result.map((r) => { return r.RoutingProfileId; })
    await rds.endConnection(con);
    return rids;
  } catch (error) {
    console.log("Error while fetching supervisor team info:", {error, data});
    throw error;
  }
}

async function addAgentDetailsInCache(redisClient, eventData, agentId) {
  try {
    const hierarchyId = getHierarchyId(eventData);
    const db_creds = await rds.getSecret(process.env.secretName);
    const query = `SELECT DISTINCT UserId FROM Users WHERE isDeleted = 0 AND UserHierarchyGroupId IN 
    (SELECT HierarchyId FROM Hierarchy_Group WHERE HierarchyId = ? OR ParentGroupId = ?)`;
    const con = await rds.createConnectionwithDB(JSON.parse(db_creds));
    const result = await rds.getRecordFromRDS(con, query, [hierarchyId, hierarchyId]);
    await rds.endConnection(con);
    const userIDs = result.map((user) => { return user.UserId; });
    await redisClient.set(`${agentId}_team`, JSON.stringify(userIDs));
  } catch (error) {
    console.log("Error while adding agent details in cache:", {error, eventData});
  }
}

async function setAgentStateInCache(redisClient, agentId, record) {
  try {
    let agentState;
    const currentContactState = getContactState(record);
    const contactChannel = getContactChannel(record);
    const currentStateType = record.CurrentAgentSnapshot.AgentStatus.Type;
    switch (currentStateType) {
      case 'ROUTABLE':
        agentState = 'Available';
        break;
      case 'CUSTOM':
        agentState = 'Not Ready';
        break;
      case 'OFFLINE':
        agentState = 'Offline';
        break;
    }
  
    if (record.CurrentAgentSnapshot?.Contacts?.length > 0) {
      agentState = 'Busy';
    }
    let agentInfo = await redisClient.get(agentId);
    console.log("Fetched agent info from Cache:", agentInfo);
    if (agentInfo) {
      agentInfo = JSON.parse(agentInfo);
      agentInfo.state = agentState;
      agentInfo.stateType = currentStateType;
      agentInfo.currentContactType = contactChannel;
      agentInfo.agentId = agentId;
      agentInfo.currentContactState = currentContactState || null;
      console.log("Updating agent info in Cache:", agentInfo);
      await redisClient.set(agentId, JSON.stringify(agentInfo));
    } else {
      agentInfo = {
        state: agentState,
        stateType: currentStateType,
        currentContactType: contactChannel,
        agentId: agentId,
        currentContactState: currentContactState || null
      };
      console.log("Creating new agent info in Cache:", agentInfo);
      await redisClient.set(agentId, JSON.stringify(agentInfo));
    }
  } catch (error) {
    console.log("Error while setting agent state in cache:", {error, record, agentId});
    throw error;
  }
}

function getContactState(record) {
  let contactCount = record.CurrentAgentSnapshot?.Contacts?.length;
  let CurrentContactState = null;
  for (let i = 0; i < contactCount; i++) {
    if (record.CurrentAgentSnapshot !== null) {
      CurrentContactState = record.CurrentAgentSnapshot?.Contacts?.[i]?.State || null;
      console.log("Current Contact State:", CurrentContactState);
    }
  }
  return CurrentContactState;
}
function getContactChannel(record) {

  const contacts = record.CurrentAgentSnapshot?.Contacts?.map((r) => { return r.Channel });
  if (contacts.includes('VOICE')) {
    return 'VOICE';
  }
  else if (contacts.includes('CHAT')) {
    return 'CHAT';
  }
  else if (contacts.includes('TASK')) {
    return 'TASK';
  }
  return null
}