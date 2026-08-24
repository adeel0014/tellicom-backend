/* In this lambda, the data of agents, supervisor will dumped in User-Event-Detail and User-Event-Detail-RealTime 
    table.
*/
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const mysql = require('rds/node_modules/mysql2');
const momentTimezone = require('rds/node_modules/moment-timezone');
const rds = require('rds');
const sqs = new SQSClient();

exports.handler = async function (event, context) {
  let conDB;
  try {
    const db_credentials = await rds.getSecret(process.env.secretName);

    conDB = await rds.createConnectionwithDB(JSON.parse(db_credentials));
    for (const record of event.Records) {
      let payload = JSON.parse(Buffer.from(record.kinesis.data, "base64").toString("utf-8"));

      try {
        if (payload.EventType != 'HEART_BEAT') {
          console.log("Decoded payload:", JSON.stringify(payload));

          await processStreamData(conDB, payload);
        }
        else {
          console.log("HEART BEAT event ignored ", payload.CurrentAgentSnapshot.Configuration?.Username);
        }

      }
      catch (error) {
        console.log("Error while processing stream data:", {error, payload});
        await sqsImplementation(payload);
      }
    }
  }
  catch (error) {
    console.log("Error while processing request:", {error, event});
    if (error.code != 'ER_DUP_ENTRY') {
      await sqsImplementation(event);
    }

  }
  finally {
    await endConnection(conDB);
  }
};
async function sqsImplementation(event) {
  try {
    const SQSparams = {
      MessageBody: JSON.stringify(event),
      QueueUrl: process.env.sqsURL,
      MessageGroupId: '' + Date.now() + '',
      MessageDeduplicationId: '' + Date.now() + '',
    };
    const command = new SendMessageCommand(SQSparams);
    await sqs.send(command);
  } catch (error) {
    console.log("Error while sending data to SQS", error);
    throw error;
  }
}

async function processStreamData(conDB, record, index, length) {
  if (await isUserExist(conDB, record)) {
    await insertRecordInRDS(conDB, record);
  }
}
async function isUserExist(conDB, record) {
  const id = record.AgentARN.substring(record.AgentARN.lastIndexOf("/") + 1);
  const query = "SELECT COUNT(*) as count FROM Users WHERE UserID = ?";
  const result = await getRecordFromRDS(conDB, query, [id]);
  return result[0].count;
}

async function insertRecordInRDS(conDB, record) {
  const getZone = await getTimezone(conDB);
  const { id, max, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId } = await extractValues(record, getZone);
  const resultUserEvent = await getRecordFromRDS(conDB, `SELECT * FROM User_Event_Detail_Realtime where UserId=?`, [id]);
  const PromisesRDS = [];

  if (max > 0) {
    await processContactEvents({conDB, record, getZone, id, max, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS});
  } else {
    await processNoContactEvents({conDB, record, getZone, id, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS});
  }

  await Promise.all(PromisesRDS);
}

async function processContactEvents(params) {
  const {conDB, record, getZone, id, max, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS} = params;
  for (let i = 0; i < max; i++) {
    const conDetail = extractContactID(record.CurrentAgentSnapshot?.Contacts);
    const conDetailString = conDetail.ContactId;
    const contactStates = extractContactStates(record, i, getZone, conDetail);
    const eventTimeStamp = formatTimezone(getZone, record.EventTimestamp);

    await saveUserEvent(conDB, buildUserEventPayload({record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username}));
    await handleRealtimeEvent({conDB, record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS});
  }
}

async function processNoContactEvents(params) {
  const {conDB, record, getZone, id, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS} = params;
  const { currentContacts = [], previousContacts = [] } = extractSnapshotContacts(record);
  const [currentContact = {}, previousContact = {}] = [currentContacts[0], previousContacts[0]];
  const contactStates = buildNoContactStates(currentContact, previousContact, getZone);
  const eventTimeStamp = formatTimezone(getZone, record.EventTimeStamp);
  const previousStateType = record.PreviousAgentSnapshot?.AgentStatus?.Type;
  const conDetailString = extractContactID(record.CurrentAgentSnapshot?.Contacts || []).ContactId;

  await saveUserEvent2(conDB, buildUserEventPayload({record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username}));
  await handleRealtimeEventNoContact({conDB, record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, previousStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS});
}

function extractContactStates(record, index, timezone, conDetail) {
  const previousStateType = record.PreviousAgentSnapshot?.AgentStatus?.Type;
  const previousContact = record.PreviousAgentSnapshot?.Contacts?.[index];
  const currentContact = record.CurrentAgentSnapshot?.Contacts?.[index];

  return {
    PreviousContactState: previousContact?.State || null,
    PreviousContactStartTime: formatTimezone(timezone, previousContact?.StateStartTimestamp ?? null),
    PreviousContactStateChannel: previousContact?.Channel ?? null,
    CurrentContactState: conDetail.voiceConnected ? 'CONNECTED' : currentContact?.State || null,
    CurrentContactStartTime: currentContact ? formatTimezone(timezone, currentContact.StateStartTimestamp) : null,
    CurrentContactStateChannel: conDetail.voiceConnected ? 'VOICE' : currentContact?.Channel || null,
    previousStateType
  };
}

function extractSnapshotContacts(record) {
  return {
    currentContacts: record.CurrentAgentSnapshot?.Contacts || [],
    previousContacts: record.PreviousAgentSnapshot?.Contacts || []
  };
}

function buildNoContactStates(currentContact, previousContact, timezone) {
  return {
    CurrentContactState: currentContact.State || null,
    CurrentContactStartTime: formatTimezone(timezone, currentContact.StateStartTimestamp) || null,
    CurrentContactStateChannel: currentContact.Channel || null,
    PreviousContactState: previousContact.State || null,
    PreviousContactStartTime: formatTimezone(timezone, previousContact.StateStartTimestamp) || null,
    PreviousContactStateChannel: previousContact.Channel || null
  };
}

function buildUserEventPayload(params) {
  const {record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username} = params;
  return {
    record,
    id,
    conDetailString,
    agentState,
    agentStateStartTime,
    CurrentContactState: contactStates.CurrentContactState,
    CurrentContactStartTime: contactStates.CurrentContactStartTime,
    eventTimeStamp,
    previousState,
    PreviousStateStartTime,
    PreviousContactState: contactStates.PreviousContactState,
    PreviousContactStartTime: contactStates.PreviousContactStartTime,
    PreviousContactStateChannel: contactStates.PreviousContactStateChannel,
    CurrentContactStateChannel: contactStates.CurrentContactStateChannel,
    username
  };
}

async function handleRealtimeEvent(params) {
  const { conDB, record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS } = params;
  const realtimeValues = buildRealtimeInsertValues({record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, routingProfileId});

  if (resultUserEvent.length === 0) {
    PromisesRDS.push(InsertIntoRDS(conDB, getRealtimeInsertQuery(), realtimeValues));
  } else {
    const eventRealTimePayload = buildRealtimeUpdatePayload({conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, record, previousState, PreviousStateStartTime, currentStateType, id, currentActiveContacts, routingProfileId});
    await Promise.all(resultUserEvent.filter(event => event.UserId === id).map(() => updateUserEventDetailRealtime(conDB, eventRealTimePayload)));
  }
}

async function handleRealtimeEventNoContact(params) {
  const { conDB, record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, previousStateType, currentActiveContacts, routingProfileId, resultUserEvent, PromisesRDS } = params;
  if (resultUserEvent.length === 0) {
    const values = buildRealtimeInsertValues({record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, routingProfileId});
    PromisesRDS.push(InsertIntoRDS(conDB, getRealtimeInsertQuery(), values));
  } else {
    const eventRealTimePayload = buildRealtimeUpdatePayload({conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, record, previousState, PreviousStateStartTime, currentStateType, id, currentActiveContacts, routingProfileId, previousStateType});
    await Promise.all(resultUserEvent.filter(({ UserId }) => UserId === id).map(() => updateUserEventDetailRealtime(conDB, eventRealTimePayload)));
  }
}

function getRealtimeInsertQuery() {
  return `INSERT INTO User_Event_Detail_Realtime (EventId, AWSAccountId, UserId, ContactId, CurrentState, CurrentStateTime, CurrentContactState, CurrentContactStartTime, EventTimeStamp, EventType, PreviousState, PreviousStateTime, PreviousContactState, CurrentStateType, PreviousContactStartTime, PreviousContactChannel, CurrentContactChannel, Username, RoutingProfileId) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
}

function buildRealtimeInsertValues(params) {
  const { record, id, conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, previousState, PreviousStateStartTime, username, currentStateType, routingProfileId } = params;
  return [
    record.EventId,
    record.AWSAccountId,
    id,
    conDetailString,
    agentState,
    agentStateStartTime,
    contactStates.CurrentContactState,
    contactStates.CurrentContactStartTime,
    eventTimeStamp,
    record.EventType,
    previousState,
    PreviousStateStartTime,
    contactStates.PreviousContactState,
    currentStateType,
    contactStates.PreviousContactStartTime,
    contactStates.PreviousContactStateChannel,
    contactStates.CurrentContactStateChannel,
    username,
    routingProfileId
  ];
}

function buildRealtimeUpdatePayload(params) {
  const { conDetailString, agentState, agentStateStartTime, contactStates, eventTimeStamp, record, previousState, PreviousStateStartTime, currentStateType, id, currentActiveContacts, routingProfileId, previousStateType } = params;
  return {
    conDetailString,
    agentState,
    agentStateStartTime,
    CurrentContactState: contactStates.CurrentContactState,
    CurrentContactStartTime: contactStates.CurrentContactStartTime,
    eventTimeStamp,
    record,
    previousState,
    PreviousStateStartTime,
    PreviousContactState: contactStates.PreviousContactState,
    PreviousContactStartTime: contactStates.PreviousContactStartTime,
    PreviousContactStateChannel: contactStates.PreviousContactStateChannel,
    CurrentContactStateChannel: contactStates.CurrentContactStateChannel,
    currentStateType,
    previousStateType: previousStateType || contactStates.previousStateType,
    id,
    currentActiveContacts,
    routingProfileId
  };
}

// extracting contact ID while prioritizing CONNECTED VOICE contacts
function extractContactID(contacts) {
  let voiceConnected = false;
  let ContactId = null;
  try {
    if (Array.isArray(contacts) && contacts.length > 0) {
      for (const item of contacts) {
        if (item.Channel === "VOICE" && item.State === "CONNECTED") {
          ContactId = item.ContactId;
          voiceConnected = true;
          break;
        }
      }

      // If no matching item was found, use the ContactId from the first item (if it exists)
      if (ContactId === null && contacts.length > 0) {
        ContactId = contacts[0].ContactId;
      }
    }
  } catch (error) {
    console.log("Error while getting contact ID from contacts array:",{error, contacts});
  }
  return {
    ContactId,
    voiceConnected,
  };
}

async function saveUserEvent2(conDB, userEventPayload2) {
  const {
    record, 
    id, 
    conDetailString, 
    agentState, 
    agentStateStartTime, 
    CurrentContactState, 
    CurrentContactStartTime, 
    eventTimeStamp, 
    previousState, 
    PreviousStateStartTime, 
    PreviousContactState, 
    PreviousContactStartTime, 
    PreviousContactStateChannel, 
    CurrentContactStateChannel, 
    username
  } = userEventPayload2;
  const currentStateType = record.CurrentAgentSnapshot.AgentStatus.Type;
  const previousStateType = record.PreviousAgentSnapshot.AgentStatus.Type;

  const sql = `INSERT IGNORE INTO User_Event_Detail(EventId, AWSAccountId, UserId, ContactId, CurrentState, CurrentStateTime, CurrentContactState,
  CurrentContactStartTime, EventTimeStamp, EventType, PreviousState, PreviousStateTime, PreviousContactState, PreviousContactStartTime,
  PreviousContactChannel, CurrentContactChannel, Username, CurrentStateType, PreviousStateType) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  const values = [
    record.EventId,
    record.AWSAccountId,
    id,
    conDetailString,
    agentState,
    agentStateStartTime,
    CurrentContactState,
    CurrentContactStartTime,
    eventTimeStamp,
    record.EventType,
    previousState,
    PreviousStateStartTime,
    PreviousContactState,
    PreviousContactStartTime,
    PreviousContactStateChannel,
    CurrentContactStateChannel,
    username,
    currentStateType,
    previousStateType
  ];

  await InsertIntoRDS(conDB, sql, values);
}

async function saveUserEvent(conDB, userEventPayload) {
  const {
    record,
    id, 
    conDetailString, 
    agentState, 
    agentStateStartTime, 
    CurrentContactState, 
    CurrentContactStartTime, 
    eventTimeStamp, 
    previousState, 
    PreviousStateStartTime, 
    PreviousContactState, 
    PreviousContactStartTime, 
    PreviousContactStateChannel, 
    CurrentContactStateChannel, 
    username
  } = userEventPayload;
  const { AgentStatus: { Type: currentStateType } } = record.CurrentAgentSnapshot;
  const { AgentStatus: { Type: previousStateType } } = record.PreviousAgentSnapshot;

  const sql = `INSERT INTO User_Event_Detail (EventId, AWSAccountId, UserId, ContactId, CurrentState, CurrentStateTime, CurrentContactState,
    CurrentContactStartTime, EventTimeStamp, EventType, PreviousState, PreviousStateTime, PreviousContactState, CurrentStateType, PreviousStateType,
    PreviousContactStartTime, PreviousContactChannel, CurrentContactChannel, Username) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  const values = [
    record.EventId,
    record.AWSAccountId,
    id,
    conDetailString,
    agentState,
    agentStateStartTime,
    CurrentContactState,
    CurrentContactStartTime,
    eventTimeStamp,
    record.EventType,
    previousState,
    PreviousStateStartTime,
    PreviousContactState,
    currentStateType,
    previousStateType,
    PreviousContactStartTime,
    PreviousContactStateChannel,
    CurrentContactStateChannel,
    username
  ];

  await InsertIntoRDS(conDB, sql, values);

}

async function updateUserEventDetailRealtime(conDB, eventRealTimePayload) {
  const {
    conDetailString, 
    agentState, 
    agentStateStartTime, 
    CurrentContactState, 
    CurrentContactStartTime, 
    eventTimeStamp, 
    record, 
    previousState, 
    PreviousStateStartTime, 
    PreviousContactState, 
    PreviousContactStartTime, 
    PreviousContactStateChannel, 
    CurrentContactStateChannel, 
    currentStateType,
    previousStateType, 
    id, 
    currentActiveContacts, 
    routingProfileId
  } = eventRealTimePayload;
  await resetValues(conDB, id, eventTimeStamp);
  let currentState;
  let TimeInState = 0;
  TimeInState = (new Date(agentStateStartTime) - new Date(PreviousStateStartTime)) / 1000;
  if ((PreviousContactState == 'CONNECTED' || PreviousContactState == 'CONNECTED_ONHOLD')  &&  (CurrentContactState == 'ENDED' || CurrentContactState == 'CONNECTED_ONHOLD' || CurrentContactState == 'CONNECTED') && currentStateType == 'ROUTABLE') {
    TimeInState = (new Date(CurrentContactStartTime) - new Date(PreviousContactStartTime)) / 1000;
    if(TimeInState >= 0){
      currentState = `BusyTime = BusyTime + ?`;
    }
  }

  else if (PreviousContactState == 'ENDED' && currentStateType == 'ROUTABLE') {
    TimeInState = (new Date(eventTimeStamp) - new Date(PreviousContactStartTime)) / 1000;
    currentState = `ACWTime = ACWTime + ?`;
  }

  else if (previousStateType == 'ROUTABLE') {
    currentState = `TimeInRoutableState = TimeInRoutableState + ?`;
  }
  else if (previousStateType == 'CUSTOM') {
    currentState = `TimeInNotRoutableState = TimeInNotRoutableState + ?`;
  }
  const field = [
    conDetailString,
    agentState,
    agentStateStartTime,
    CurrentContactState,
    CurrentContactStartTime,
    eventTimeStamp,
    record.EventType,
    previousState,
    PreviousStateStartTime,
    PreviousContactState,
    PreviousContactStartTime,
    PreviousContactStateChannel,
    CurrentContactStateChannel,
    currentStateType,
    currentActiveContacts,
    routingProfileId
  ];
let sqlUpdate = `
UPDATE User_Event_Detail_Realtime
SET ContactId=?, CurrentState=?, CurrentStateTime=?, CurrentContactState=?, CurrentContactStartTime=?, EventTimeStamp=?, EventType=?, PreviousState=?, PreviousStateTime=?, PreviousContactState=?, PreviousContactStartTime=?, PreviousContactChannel=?, CurrentContactChannel=?, CurrentStateType=?, Contacts=?, RoutingProfileId=?`;
if (currentState && currentState.length > 0) {
  sqlUpdate += `,${currentState}  WHERE UserId=?`;
  field.push(TimeInState);
  field.push(id);
}
else {
  sqlUpdate += ` WHERE UserId=?`;
  field.push(id);
}
await getRecordFromRDS(conDB, sqlUpdate, field);
}

async function extractValues(record, timezone) {
  let currentActiveContacts = [];
  const id = record.AgentARN.substring(record.AgentARN.lastIndexOf("/") + 1);
  const currentStateType = record.CurrentAgentSnapshot.AgentStatus.Type;
  const agentState = currentStateType === 'ROUTABLE' ? 'Available' : record.CurrentAgentSnapshot.AgentStatus.Name;
  const agentStateStartTime = formatTimezone(timezone, record.CurrentAgentSnapshot.AgentStatus.StartTimestamp);
  const previousState = record.PreviousAgentSnapshot?.AgentStatus?.Type === 'ROUTABLE' ? 'Available' : record?.PreviousAgentSnapshot?.AgentStatus?.Name;
  const PreviousStateStartTime = formatTimezone(timezone, record.PreviousAgentSnapshot?.AgentStatus?.StartTimestamp || null);
  const prevLength = record.PreviousAgentSnapshot?.Contacts?.length || 0;
  const currLength = record.CurrentAgentSnapshot?.Contacts?.length || 0;
  const max = Math.max(currLength, prevLength);
  const username = record.CurrentAgentSnapshot.Configuration?.Username || null;
  currentActiveContacts = await transformContactArray(record.CurrentAgentSnapshot.Contacts, timezone, username);
  const routingProfileId = record.CurrentAgentSnapshot?.Configuration?.RoutingProfile?.ARN?.split('routing-profile/').pop() || null;


  // stringify the current contacts array to dump in database
  currentActiveContacts = JSON.stringify(currentActiveContacts);

  return {
    id,
    max,
    agentState,
    agentStateStartTime,
    previousState,
    PreviousStateStartTime,
    username,
    currentStateType,
    currentActiveContacts,
    routingProfileId
  };
}

async function transformContactArray(inputArray, timezone, username) {
  try {
    return inputArray.map(item => {
      const { ContactId, InitialContactId, Channel, State, StateStartTimestamp } = item;
      let startTimeFormatted = formatTimezone(timezone, StateStartTimestamp);

      return {
        contactId: ContactId,
        initialContactId: InitialContactId,
        Channel: Channel,
        State: State,
        StartTimestampUTC: StateStartTimestamp,
        StartTimestamp: startTimeFormatted,
        AgentName: username
      };
    });
  } catch (error) {
    console.log('Error while processing current contacts array:', {error, inputArray, timezone, username});
    throw error;
  }
}

async function InsertIntoRDS(con, sql, fields) {
  let promise = new Promise((resolve, reject) => {
    con.query(sql, fields, function (err, result) {
      if (err) {
        reject(err);
      }
      resolve(result);
    });
  });
  let result = await promise;
  return result;
}


async function endConnection(con) {
  console.log("In end DB connection method", con);
  return new Promise((resolve, reject) => {
    con.end((error) => (error ? reject(error) : resolve()));
  });
}

async function getRecordFromRDS(con, query, queryFields) {
  const sql = query;
  console.log(queryFields);
  let promise = new Promise((resolve, reject) => {
    con.query(sql, queryFields, function (err, result, fields) {
      if (err) {
        console.log("Query failed", err);
        reject(err);
      }
      else {
        resolve(result);
      }
    });
  });
  let result = await promise;
  return result;
}


async function getTimezone(conDB) {
  try {
    const sql = `SELECT * from Admin_Configurations_V2 where configName = 'Timezone'`;
    let timezoneStr = await getRecordFromRDS(conDB, sql, []);
    timezoneStr = timezoneStr[0]?.value;
    if (timezoneStr) {
      let timezone = timezoneStr.split('-')[1].trim();
      return timezone;
    }
    return null;

  }
  catch (error) {
    console.log(`Error while fetching timezone:`, error);
    return null;
  }
}

function formatTimezone(timezone, datetime) {
  try {
    if (datetime === null || datetime === 'null') {
      return null;
    }
    datetime = momentTimezone(datetime).tz(timezone).format();
    let date = datetime.split('T')[0];
    let time = datetime.split('T')[1];
    if (time.includes('+'))
      time = time.split('+')[0];
    else {
      time = time.split('-')[0];
    }
    time = time.replace('Z', '');
    datetime = date + ' ' + time;

    return datetime;
  }
  catch (error) {
    console.log("Error in formating the timezone:", error);
    return null;
  }
}


async function resetValues(conDB, userId, eventTimestamp) {
  const query = `SELECT * from User_Event_Detail_Realtime where UserId = ?`;
  const updateQuery = ' Update User_Event_Detail_Realtime Set TimeInRoutableState = 0 ,TimeInNotRoutableState = 0,BusyTime = 0, ACWTime = 0  Where UserId = ?;'
  let lastEventTimeStamp;
  const result = await getRecordFromRDS(conDB, query, [userId]);
  if (result) {
    lastEventTimeStamp = result[0].EventTimeStamp;
  }
  if (!compareDates(lastEventTimeStamp, eventTimestamp)) {
    await getRecordFromRDS(conDB, updateQuery, [userId]);
  }
}

function compareDates(lastEventTimeStamp, currentEventTimeStamp) {
  const date1 = new Date(lastEventTimeStamp); // First date
  const date2 = new Date(currentEventTimeStamp); // Second date

  return date1.toDateString() === date2.toDateString();
}
