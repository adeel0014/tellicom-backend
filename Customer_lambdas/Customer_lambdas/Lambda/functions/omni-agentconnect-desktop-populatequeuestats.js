const mysql = require("rds/node_modules/mysql2");
const rds = require("rds");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const moment = require("rds/node_modules/moment-timezone");
const { ConnectClient, GetMetricDataV2Command } = require("@aws-sdk/client-connect");
const client = new ConnectClient();
const secretsManagerClient = new SecretsManagerClient();
const sleep = async (waitTimeInMs) => new Promise(resolve => setTimeout(resolve, waitTimeInMs));
exports.handler = async (event, context, callback) => {
  const db_credentials = await getSecret();
  let conDB = await rds.createConnectionwithDB(JSON.parse(db_credentials));

  let { EndTime, StartTime } = await setCurrentDateTime(conDB);

  try {
    const queues = await getQueues(conDB);
    console.log("DB Queues for stats", queues);
    let queueIds = queues.map((r) => {
      return r.QueueId;
    }); // ids from qa sla settings table data.
    const iterations = Math.ceil(queueIds.length / 100);
    let qIdsFromQstats = await getQueuesFromStatsTable(conDB);
    for (let i = 0; i < iterations; i++) {
      await sleep(1000);
      const qIds = queueIds.splice(0, 100);
      await processHistoricalStats(EndTime, qIds, StartTime, conDB, qIdsFromQstats);
    }
  } catch (error) {
    console.error('Error in populate queue stats:', error);
    throw error;
  } finally {
    await endConnection(conDB);
  }

};

async function processHistoricalStats(EndTime, queueIds, StartTime, conDB, qIdsFromQueueStats) {
  //queueIds are those ids which exists in queue stats table and will be processed in current iteration

  const historicalStats = await getHistoricalStats(EndTime, queueIds, StartTime);

  await saveHistoricalStatsInDB(historicalStats, conDB, qIdsFromQueueStats);

  await resetHistoricalStats(historicalStats, queueIds, conDB);
  return historicalStats;
}

async function getSecret() {
  console.log({ secretName: process.env.secretName });
  const params = {
    SecretId: process.env.secretName
  };
  const command = new GetSecretValueCommand(params);
  let data = await secretsManagerClient.send(command);
  return data.SecretString;
}



async function setCurrentDateTime(conDB) {
  const timezone = await fetchTimezone(conDB);

  const customerDateTime = moment().tz(timezone).format();
  const customerHours = customerDateTime.split("T")[1].split(":")[0];

  const st = moment().subtract(customerHours, "hours").set({ minute: 0, second: 0, millisecond: 0 });
  const EndTime = setEndTime();
  const StartTime = new Date(st);

  return { EndTime, StartTime };
}


async function fetchTimezone(conDB) {
  let resp = await getRecordFromRDS(conDB, `SELECT * from Admin_Configurations_V2 where configName = 'Timezone'`);
  resp = resp[0].value;
  return resp.split("-")[1].trim();
}

async function getRecordFromRDS(con, query, queryFields) {
  const sql = query;

  let promise = new Promise((resolve, reject) => {
    con.query(sql, queryFields, function(err, result, fields) {
      if (err) {
        console.log("Query failed", err);
        con.end(function(err) {
          console.log(err);
        });
        reject(err);
      } else {
        resolve(result);
      }
    });
  });
  return await promise;
}

function setEndTime() {
  const endTime = new Date();
  endTime.setMinutes(endTime.getMinutes() - 1);
  console.log("Adjusted EndTime:", endTime);
  return endTime;
}

async function getQueues(conDB) {
  try {
    const sql = `Select QueueId from Queue_Detail Where QueueType ='STANDARD' and isDeleted = 0`;
    return await getRecordFromRDS(conDB, sql);

  } catch (error) {
    console.error(`Error in get queue stats`, error);
    return [];
  }
}


async function getQueuesFromStatsTable(conDB) {
  const resp = await getRecordFromRDS(conDB, "SELECT QueueId, Channel FROM Queue_Stats");
  return resp.map(r => ({ QueueId: r.QueueId, Channel: r.Channel }));
}


async function getHistoricalStats(EndTime, queueIds, StartTime) {
  console.log("Time Range & ARN", { StartTime, EndTime, ARN: process.env.InstanceARN });
  const historical_metrics = createHistoricalMetricObject();
  const params = {
    StartTime: StartTime,
    EndTime: EndTime,
    Filters: [
      {
        FilterKey: "CHANNEL",
        FilterValues: ["VOICE", "CHAT", "TASK"]
      },
      {
        FilterKey: "QUEUE",
        FilterValues: queueIds
      }
    ],
    Metrics: historical_metrics,
    ResourceArn: process.env.InstanceARN,
    Groupings: ["QUEUE", "CHANNEL"]
  };

  const command = new GetMetricDataV2Command(params);
  return await client.send(command);
}


function createHistoricalMetricObject() {
  return [
    {
      Name: "SERVICE_LEVEL",
      Threshold: [
        {
          Comparison: "LT",
          ThresholdValue: Number("20.0")
        }
      ]
    },
    {
      Name: "SERVICE_LEVEL",
      Threshold: [
        {
          Comparison: "LT",
          ThresholdValue: Number("30.0")
        }
      ]
    },
    {
      Name: "SERVICE_LEVEL",
      Threshold: [
        {
          Comparison: "LT",
          ThresholdValue: Number("60.0")
        }
      ]
    },
    {
      Name: "SERVICE_LEVEL",
      Threshold: [
        {
          Comparison: "LT",
          ThresholdValue: Number("120.0")
        }
      ]
    },
    {
      Name: "SERVICE_LEVEL",
      Threshold: [
        {
          Comparison: "LT",
          ThresholdValue: 180
        }
      ]
    },
    { Name: "CONTACTS_HANDLED" },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["INBOUND"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["WEBRTC_API"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["TRANSFER"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["QUEUE_TRANSFER"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["OUTBOUND"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["CALLBACK"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "INITIATION_METHOD",
          MetricFilterValues: ["API"]
        }
      ]
    },
    {
      Name: "CONTACTS_HANDLED",
      MetricFilters: [
        {
          MetricFilterKey: "DISCONNECT_REASON",
          MetricFilterValues: ["AGENT_DISCONNECT"]
        }
      ]
    },
    { Name: "CONTACTS_ABANDONED" },
    { Name: "AVG_QUEUE_ANSWER_TIME" },
    { Name: "AVG_HOLD_TIME" },
    { Name: "AVG_HANDLE_TIME" },
    { Name: "CONTACTS_QUEUED" },
    { Name: "AGENT_NON_RESPONSE" },
    { Name: "MAX_QUEUED_TIME" },
    { Name: "AVG_ABANDON_TIME" },
    { Name: "CONTACTS_HOLD_ABANDONS" },
    { Name: "CONTACTS_TRANSFERRED_OUT" },
    { Name: "CONTACTS_TRANSFERRED_OUT_FROM_QUEUE" },
    { Name: "AGENT_OCCUPANCY" },
    { Name: "AVG_AFTER_CONTACT_WORK_TIME" },
    { Name: "AVG_INTERACTION_TIME" },
    { Name: "AVG_INTERACTION_AND_HOLD_TIME" },
    { Name: "AVG_RESOLUTION_TIME" },
    { Name: "AVG_GREETING_TIME_AGENT" }
  ];
}

async function saveHistoricalStatsInDB(historicalStats, conDB, qIdsFromQueueStats) {//NOSONAR
  const count = historicalStats.MetricResults.length;
  //loop through historical stats data
  for (let i = 0; i < count; i++) {
    // eslint-disable-next-line prefer-const
    const queueId = historicalStats.MetricResults[i].Dimensions.QUEUE;
    const channel = historicalStats.MetricResults[i].Dimensions.CHANNEL;
    let contactMissed = 0,
      contactsHandled = 0,
      contactsAbandoned = 0,
      handleTime = 0,
      contactsQueued = 0,
      queuedTime = 0,
      abandonTime = 0,
      queueAnswerTime = 0,
      holdTime = 0,
      serviceLevel20 = "N/A",
      serviceLevel30 = "N/A",
      serviceLevel60 = "N/A",
      serviceLevel120 = "N/A",
      serviceLevel180 = "N/A",
      contactsHandledIncoming = 0,
      contactsHandledOutbound = 0,
      callbackContactsHandled = 0,
      contacts_Consulted = 0,
      contacts_Agent_Hung_Up_First = 0,
      contacts_Hold_Abandons = 0,
      contacts_Transferred_In = 0,
      contacts_Transferred_Out = 0,
      contacts_Transferred_In_From_Queue = 0,
      contacts_Transferred_Out_From_Queue = 0,

      Occupancy = 0,
      After_Contact_Work_Time = 0,
      Interaction_Time = 0,
      Interaction_And_Hold_Time = 0,
      API_Contacts_Handled_Inbound = 0,
      API_Contacts_Handled_Outbound = 0,
      AverageAgentGreetingTime = 0,
      AverageResolutionTime = 0;

    // loop through collection
    for (const collection of historicalStats.MetricResults[i].Collections) {
      switch (collection.Metric.Name) {
        case "AGENT_NON_RESPONSE":
          contactMissed = collection.Value ?? 0;
          break;
        case "CONTACTS_ABANDONED":
          contactsAbandoned = collection.Value ?? 0;
          break;
        case "CONTACTS_HANDLED":{ // Wrapped in a block to allow lexical declarations (e.g., const) to avoid scope issues in switch-case
          // Check if MetricFilters array exists and has the first element,
          // and if MetricFilterValues array exists and has the first element
          const initiationMethod = collection.Metric.MetricFilters?.[0]?.MetricFilterValues?.[0];
          if (initiationMethod) {
            switch (initiationMethod) {
              case "INBOUND":
              case "WEBRTC_API":
              case "TRANSFER":
              case "QUEUE_TRANSFER":
                contactsHandledIncoming += collection.Value ?? 0;
                break;
              case "OUTBOUND":
                contactsHandledOutbound = collection.Value ?? 0;
                break;
              case "CALLBACK":
                callbackContactsHandled = collection.Value ?? 0;
                break;
              case "AGENT_DISCONNECT":
                contacts_Agent_Hung_Up_First = collection.Value ?? 0;
                break;
              case "API":
                if (channel === "VOICE") {
                  API_Contacts_Handled_Outbound = collection.Value ?? 0;
                } else {
                  API_Contacts_Handled_Inbound = collection.Value ?? 0;
                }
                break;
              default:
                console.warn("Unhandled initiation method for CONTACTS_HANDLED: ", initiationMethod);
            }
          } else {
            contactsHandled = collection.Value ?? 0;
            break;
          }
          break;
        }
        case "AVG_HANDLE_TIME":
          handleTime = collection.Value ?? 0;
          break;
        case "CONTACTS_QUEUED":
          contactsQueued = collection.Value ?? 0;
          break;
        case "MAX_QUEUED_TIME":
          queuedTime = collection.Value ?? 0;
          break;
        case "AVG_ABANDON_TIME":
          abandonTime = collection.Value ?? 0;
          break;
        case "AVG_QUEUE_ANSWER_TIME":
          queueAnswerTime = collection.Value ?? 0;
          break;
        case "AVG_HOLD_TIME":
          holdTime = collection.Value;
          break;
        case "CONTACTS_HOLD_ABANDONS":
          contacts_Hold_Abandons = collection.Value ?? 0;
          break;
        case "CONTACTS_TRANSFERRED_OUT":
          contacts_Transferred_Out = collection.Value ?? 0;
          break;
        case "CONTACTS_TRANSFERRED_OUT_FROM_QUEUE":
          contacts_Transferred_Out_From_Queue = collection.Value ?? 0;
          break;
        case "AGENT_OCCUPANCY":
          Occupancy = collection.Value ?? 0;
          break;
        case "AVG_AFTER_CONTACT_WORK_TIME":
          After_Contact_Work_Time = collection.Value ?? 0;
          break;

        case "AVG_INTERACTION_TIME":
          Interaction_Time = collection.Value ?? 0;
          break;
        case "AVG_INTERACTION_AND_HOLD_TIME":
          Interaction_And_Hold_Time = collection.Value ?? 0;
          break;
        case "AVG_RESOLUTION_TIME":
          AverageResolutionTime = collection.Value ?? 0;
          break;
        case "AVG_GREETING_TIME_AGENT":
          AverageAgentGreetingTime = collection.Value ?? 0;
          break;

        case "SERVICE_LEVEL": {
          const threshold = collection.Metric.Threshold[0].ThresholdValue;
          switch (threshold) {
            case 20:
              serviceLevel20 = collection.Value?.toFixed(2) ?? "N/A";
              break;
            case 30:
              serviceLevel30 = collection.Value?.toFixed(2) ?? "N/A";
              break;
            case 60:
              serviceLevel60 = collection.Value?.toFixed(2) ?? "N/A";
              break;
            case 120:
              serviceLevel120 = collection.Value?.toFixed(2) ?? "N/A";
              break;
            case 180:
              serviceLevel180 = collection.Value?.toFixed(2) ?? "N/A";
              break;
          }
        }

      }
    }

    if (qIdsFromQueueStats.some(q => q.QueueId === queueId && q.Channel === channel)) {
      console.log("Updating Queue Stats:", { queueId, channel });
      const updateQuery = `UPDATE Queue_Stats set ContactsMissed = '${contactMissed}',
        ContactsAbandoned = '${contactsAbandoned}', ContactsHandled = '${contactsHandled}', AvgHandleTime = '${handleTime}',
        ContactsQueued = '${contactsQueued}', QueuedTime = '${queuedTime}',AvgAbandonTime = '${abandonTime}',
        QueueAnswerTime = '${queueAnswerTime}', AvgHoldTime = '${holdTime}', SLA20 = '${serviceLevel20}', SLA30 = '${serviceLevel30}', SLA60 = '${serviceLevel60}',
        SLA120 = '${serviceLevel120}', SLA180 = '${serviceLevel180}',ContactsHandledIncoming = '${contactsHandledIncoming}',
        ContactsHandledOutbound = '${contactsHandledOutbound}',CallbackContactsHandled = '${callbackContactsHandled}',
        
        contacts_Consulted = '${contacts_Consulted}', Contacts_Agent_Hung_Up_First = '${contacts_Agent_Hung_Up_First}',
        Contacts_Hold_Abandons = '${contacts_Hold_Abandons}', Contacts_Transferred_In = '${contacts_Transferred_In}',
        Contacts_Transferred_Out = '${contacts_Transferred_Out}', Contacts_Transferred_In_From_Queue = '${contacts_Transferred_In_From_Queue}',
        Contacts_Transferred_Out_From_Queue = '${contacts_Transferred_Out_From_Queue}',
        Occupancy = '${Occupancy}', After_ContactWorkTime = '${After_Contact_Work_Time}', 
        Interaction_Time = '${Interaction_Time}',
        Interaction_HoldTime = '${Interaction_And_Hold_Time}', 
        API_Contacts_Handled_Inbound = '${API_Contacts_Handled_Inbound}',
        API_Contacts_Handled_Outbound = '${API_Contacts_Handled_Outbound}',
        AverageGreetingTimeAgent = '${AverageAgentGreetingTime}', 
        AverageResolutionTime = '${AverageResolutionTime}'
        where QueueId = ? and Channel =?`;
      await getRecordFromRDS(conDB, updateQuery, [queueId, channel]);

    } else {
      console.log("Inserting Queue Stats: ", { queueId, channel });
      const insert = `INSERT IGNORE INTO Queue_Stats (QueueId, Channel, ContactsMissed,ContactsAbandoned,
                ContactsHandled,AvgHandleTime,ContactsQueued,QueuedTime,AvgAbandonTime,QueueAnswerTime,AvgHoldTime,
                SLA20,SLA30,SLA60,SLA120,SLA180,ContactsHandledIncoming,ContactsHandledOutbound,CallbackContactsHandled,
                contacts_Consulted,Contacts_Agent_Hung_Up_First,Contacts_Hold_Abandons,Contacts_Transferred_In,Contacts_Transferred_Out,Contacts_Transferred_In_From_Queue,
                Contacts_Transferred_Out_From_Queue,Occupancy,After_ContactWorkTime,Interaction_Time,Interaction_HoldTime, API_Contacts_Handled_Inbound, API_Contacts_Handled_Outbound,
                AverageGreetingTimeAgent, AverageResolutionTime)
                VALUES('${queueId}','${channel}','${contactMissed}', '${contactsAbandoned}', '${contactsHandled}', '${handleTime}', '${contactsQueued}',
                '${queuedTime}', '${abandonTime}', '${queueAnswerTime}', '${holdTime}', '${serviceLevel20}', '${serviceLevel30}', '${serviceLevel60}', '${serviceLevel120}', '${serviceLevel180}',
                '${contactsHandledIncoming}','${contactsHandledOutbound}','${callbackContactsHandled}','${contacts_Consulted}','${contacts_Agent_Hung_Up_First}',
                '${contacts_Hold_Abandons}', '${contacts_Transferred_In}','${contacts_Transferred_Out}','${contacts_Transferred_In_From_Queue}',
                '${contacts_Transferred_Out_From_Queue}','${Occupancy}','${After_Contact_Work_Time}','${Interaction_Time}','${Interaction_And_Hold_Time}', '${API_Contacts_Handled_Inbound}',
                '${API_Contacts_Handled_Outbound}','${AverageAgentGreetingTime}','${AverageResolutionTime}')`;
      await getRecordFromRDS(conDB, insert);
      qIdsFromQueueStats.push({ queueId, channel });
    }
  }
}


async function resetHistoricalStats(historicalStats, queueIds, conDB) {
  // if no agent has logged in for a specific queue, all of its historical stats needs to be reset.
  // Extract both queueId and channel from historical stats
  const queueChannelPairsFromAwsStats = historicalStats.MetricResults.map((stat) => {
    return {
      queueId: stat.Dimensions.QUEUE,
      channel: stat.Dimensions.CHANNEL
    };
  });
  // Get missing queue and channel combinations from queueIds
  const missingQueueChannelPairs = queueIds.flatMap(queueId => {
    return ["VOICE", "CHAT", "TASK"].map(channel => {
      return { queueId, channel };
    });
  }).filter(pair =>
    !queueChannelPairsFromAwsStats.some(
      awsStat => awsStat.queueId === pair.queueId && awsStat.channel === pair.channel
    )
  );

  console.log("Resetting Queue Stats: ", missingQueueChannelPairs);
  // Update stats for each missing queue and channel pair
  for (const { queueId, channel } of missingQueueChannelPairs) {
    const updateQuery = `UPDATE Queue_Stats SET ContactsMissed = 0, ContactsAbandoned = 0, ContactsHandled = 0,
            AvgHandleTime = 0, ContactsQueued = 0, QueuedTime = 0, AvgAbandonTime = 0, QueueAnswerTime = 0,
            AvgHoldTime = 0, SLA20 = 'N/A', SLA30 = 'N/A', SLA60 = 'N/A', SLA120 = 'N/A', SLA180 = 'N/A',
            ContactsHandledIncoming = 0, ContactsHandledOutbound = 0, CallbackContactsHandled = 0, contacts_Consulted = 0,
            Contacts_Agent_Hung_Up_First = 0, Contacts_Hold_Abandons = 0, Contacts_Transferred_In = 0,
            Contacts_Transferred_Out = 0, Contacts_Transferred_In_From_Queue = 0, Contacts_Transferred_Out_From_Queue = 0,
            Occupancy = 0, After_ContactWorkTime = 0, Interaction_Time = 0, Interaction_HoldTime = 0, API_Contacts_Handled_Inbound = 0, API_Contacts_Handled_Outbound = 0, AverageGreetingTimeAgent = 0, AverageResolutionTime = 0
            WHERE QueueId = ? AND Channel = ?`;

    await getRecordFromRDS(conDB, updateQuery, [queueId, channel]);
  }
}

async function endConnection(con) {
  return new Promise((resolve, reject) => {
    con.end((error) => (error ? reject(error) : resolve()));
  });
}