const { ConnectClient, GetCurrentMetricDataCommand } = require("@aws-sdk/client-connect");
const client = new ConnectClient();
const mysql = require('rds/node_modules/mysql2');
const rds = require('rds');
const sleep = async (waitTimeInMs) => new Promise(resolve => setTimeout(resolve, waitTimeInMs));


exports.handler = async (event) => {
    const db_credentials = await rds.getSecret(process.env.secretName);

    let conDB = await rds.createConnectionwithDB(JSON.parse(db_credentials));
    try {
        const queues = await getQueues(conDB);
        const allQueueIds = queues.map((r) => r.QueueId);
        const iterations = Math.ceil(allQueueIds.length / 100);
        const realtimeQueues = await getRecordFromRDS(conDB, 'Select QueueId, Channel from Queue_Stats_Realtime');
        const realtimeQueueIds = realtimeQueues.map((r) => ({ QueueId: r.QueueId, Channel: r.Channel }));        

        for (let i = 0; i < iterations; i++) {
            let qIds = allQueueIds.splice(0, 100);
            console.log('Queue List: ', qIds);
            await processRealtimeStats(conDB, qIds, realtimeQueueIds);
            await sleep(1000);
        }
    } catch (error) {
        console.error('Error in populate real time data:', error);
        throw error;
    } finally {
        await endConnection(conDB);
    }

    async function processRealtimeStats(conDB, queueIds, qIdsFromQstats) {
        let queueStatsIds = qIdsFromQstats;

        const realparams = initRealtimeParams(queueIds);
        const command = new GetCurrentMetricDataCommand(realparams);
        const realstats = await client.send(command);


        const activeQueuesChannel = [];
        for (const result of realstats.MetricResults) {
            const queueId = result.Dimensions.Queue.Id;
            const channel = result.Dimensions.Channel;
            activeQueuesChannel.push({ queueId, channel });

            const metrics = getMetrics(result.Collections);
            await insertOrUpdateRealtimeStats (queueStatsIds, channel, queueId, metrics, conDB);
        }
        await resetRealtimeStatsTable(activeQueuesChannel, queueIds, conDB);
    }

    function getMetrics(collections) {
        const metrics = {
            agentsAvailable: 0,
            contactsInQueue: 0,
            agentsOnline: 0,
            oldestContactAge: 0,
            agentsNonProductive: 0,
            agentsOnContacts: 0,
            agentsStaffed: 0,
            slotsAvailable: 0,
            slotsActive: 0
        };

        for (const collection of collections) {
            switch (collection.Metric.Name) {
                case 'AGENTS_AVAILABLE':
                    metrics.agentsAvailable = collection.Value;
                    break;
                case 'CONTACTS_IN_QUEUE':
                    metrics.contactsInQueue = collection.Value;
                    break;
                case 'AGENTS_ONLINE':
                    metrics.agentsOnline = collection.Value;
                    break;
                case 'OLDEST_CONTACT_AGE':
                    metrics.oldestContactAge = collection.Value;
                    break;
                case 'AGENTS_NON_PRODUCTIVE':
                    metrics.agentsNonProductive = collection.Value;
                    break;
                case 'AGENTS_ON_CONTACT':
                    metrics.agentsOnContacts = collection.Value;
                    break;
                case 'AGENTS_STAFFED':
                    metrics.agentsStaffed = collection.Value;
                    break;
                case 'SLOTS_AVAILABLE':
                    metrics.slotsAvailable = collection.Value;
                    break;
                case 'SLOTS_ACTIVE':
                    metrics.slotsActive = collection.Value;
                    break;
            }
        }
        return metrics;
    }

    async function insertOrUpdateRealtimeStats(queueStatsIds, channel, queueId, metrics, conDB) {
            if (queueStatsIds?.some(q => q.QueueId == queueId && q.Channel == channel)) {
            const updateQuery = `
        UPDATE Queue_Stats_Realtime SET 
          AgentsAvailable = '${metrics.agentsAvailable}', ContactsInQueue = '${metrics.contactsInQueue}',
          AgentsOnline = '${metrics.agentsOnline}', OldestContactAge = '${metrics.oldestContactAge}', 
          AgentsNonProductive = '${metrics.agentsNonProductive}', AgentsOnContact = '${metrics.agentsOnContacts}', 
          AgentsStaffed = '${metrics.agentsStaffed}', SlotsAvailable = '${metrics.slotsAvailable}', SlotsActive = '${metrics.slotsActive}'
        WHERE QueueId = '${queueId}' AND Channel = '${channel}'`;
            await rds.getRecordFromRDS(conDB, updateQuery);
        } else {
            const insertQuery = `
        INSERT IGNORE INTO Queue_Stats_Realtime 
          (QueueId, Channel, AgentsAvailable, ContactsInQueue, AgentsOnContact,
           AgentsOnline, AgentsNonProductive, AgentsStaffed, OldestContactAge, 
           SlotsAvailable, SlotsActive) 
        VALUES ('${queueId}', '${channel}', '${metrics.agentsAvailable}', '${metrics.contactsInQueue}', 
                '${metrics.agentsOnContacts}', '${metrics.agentsOnline}', '${metrics.agentsNonProductive}', 
                '${metrics.agentsStaffed}', '${metrics.oldestContactAge}', '${metrics.slotsAvailable}', '${metrics.slotsActive}')`;
            await rds.getRecordFromRDS(conDB, insertQuery);
            console.log(`Record inserted for QueueId ${queueId} and Channel ${channel}`);
        }
    }
};


async function resetRealtimeStatsTable(activeQueueChannels, queueIds, conDB) {
    const inactiveQueueChannels = queueIds.flatMap(queueId =>
      ["VOICE", "CHAT", "TASK"]
        .filter(channel => !activeQueueChannels.some(active => active.queueId === queueId && active.channel === channel))
        .map(channel => ({ queueId, channel }))
    );

    const updateQuery = `
      UPDATE Queue_Stats_Realtime SET 
        AgentsAvailable = 0, ContactsInQueue = 0, AgentsOnline = 0, OldestContactAge = 0, 
        AgentsNonProductive = 0, AgentsOnContact = 0, AgentsStaffed = 0, SlotsAvailable = 0, SlotsActive = 0
      WHERE QueueId = ? AND Channel = ?`;

    for (const { queueId, channel } of inactiveQueueChannels) {
        await rds.getRecordFromRDS(conDB, updateQuery, [queueId, channel]);
    }
    console.log(`resetRealtimeStats completed`);
}




async function endConnection(con) {
    console.log("IN end connection method", con.threadId);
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
                con.end(function (err) {
                    console.log(err);
                });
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



async function getQueues(conDB) {
    try {
        let sql = `Select QueueId from Queue_Detail Where QueueType ='STANDARD' AND isDeleted = 0;`;
        return await getRecordFromRDS(conDB, sql);
    }
    catch (error) {
        console.error(`Error in get real time data`, error);
        return [];
    }
}

function initRealtimeParams(queueIds) {
    return {
        CurrentMetrics: [{
            Name: "AGENTS_AVAILABLE",
            Unit: "COUNT",
        },
            {
                Name: "CONTACTS_IN_QUEUE",
                Unit: "COUNT",
            },
            {
                Name: "OLDEST_CONTACT_AGE",
                Unit: "SECONDS",
            },
            {
                Name: "AGENTS_NON_PRODUCTIVE",
                Unit: "COUNT",
            },
            {
                Name: "AGENTS_ON_CONTACT",
                Unit: "COUNT",
            },
            {
                Name: "AGENTS_ONLINE",
                Unit: "COUNT",
            },
            {
                Name: "AGENTS_STAFFED",
                Unit: "COUNT",
            },
            {
                Name: "SLOTS_AVAILABLE",
                Unit: "COUNT"
            },
            {
                Name: "SLOTS_ACTIVE",
                Unit: "COUNT"
            },
        ],
        Filters: {
            Channels: ["VOICE", "CHAT", "TASK"],
            Queues: queueIds
        },
        InstanceId: process.env.InstanceId,
        Groupings: ["QUEUE", "CHANNEL"],
    };

}