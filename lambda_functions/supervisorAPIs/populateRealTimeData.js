const { ConnectClient, GetCurrentMetricDataCommand } = require("@aws-sdk/client-connect");
const mysql = require('rds/node_modules/mysql');
const client = new ConnectClient();

function createConnection() {
    const params = {
        host: process.env.host,
        user: process.env.user,
        password: process.env.password,
        port: process.env.port,
        database: process.env.database
    };
    return mysql.createConnection(params);
}

exports.handler = async (event) => {
    console.log("Events:", event);

    let conDB = await createConnection();
    try {
        const queues = await getQueues(conDB);
        let queueIds = queues.map((r) => { return r.QueueId; }) // ids from qa sla settings table data.
        const iterations = Math.ceil(queueIds.length / 100);
        let qIdsFromQstats = await getQueuesFromStatstbl(conDB);
        console.log(`qIdsFromQstats `, qIdsFromQstats);
        for (let i = 0; i < iterations; i++) {
            let qIds = queueIds.splice(0, 100);
            console.log('Queue List: ', qIds);
            await processRealtimeStats(conDB, qIds, qIdsFromQstats);
        }

    }
    catch (error) {
        console.log({ error });
    }
    finally {
        await endConnection(conDB);
    }


    async function processRealtimeStats(conDB, queueIds, qIdsFromQstats) {
        let queueStatsIds = qIdsFromQstats;
        console.log('queueStatsIds: ', queueStatsIds);
    
        const realparams = initRealtimeParams(queueIds);
        let queueId;
        const command = new GetCurrentMetricDataCommand(realparams);
        let realstats = await client.send(command);
        console.log("REAL STATS", JSON.stringify(realstats.MetricResults));
        let activeQueues = []
        const count = realstats.MetricResults.length;
        for (let i = 0; i < count; i++) {
            queueId = realstats.MetricResults[i].Dimensions.Queue.Id;
            activeQueues.push(queueId);
            let agentsAvailable = 0,
            contactsInQueue = 0,
            agentsOnline = 0,
            oldestContactAge = 0,
            agentsNonProductive = 0,
            agentsOnContacts = 0,
            agentsStaffed = 0;
            const count2 = realstats.MetricResults[i].Collections.length;
            for (let j = 0; j < count2; j++) {
                switch (realstats.MetricResults[i].Collections[j].Metric.Name) {
                    case 'AGENTS_AVAILABLE':
                        agentsAvailable = realstats.MetricResults[i].Collections[j].Value;
                        break;
                    case 'CONTACTS_IN_QUEUE':
                        contactsInQueue = realstats.MetricResults[i].Collections[j].Value;
                        break;
                    case 'AGENTS_ONLINE':
                        agentsOnline = realstats.MetricResults[i].Collections[j].Value;
                        break;
                    case 'OLDEST_CONTACT_AGE':
                        oldestContactAge = realstats.MetricResults[i].Collections[j].Value;
                        console.log('oldestContactAge: ', oldestContactAge);
                        break;
                    case 'AGENTS_NON_PRODUCTIVE':
                        agentsNonProductive = realstats.MetricResults[i].Collections[j].Value;
                        break;
                    case 'AGENTS_ON_CONTACT':
                        agentsOnContacts = realstats.MetricResults[i].Collections[j].Value;
                        break;
                    case 'AGENTS_STAFFED':
                        agentsStaffed = realstats.MetricResults[i].Collections[j].Value;
                }
            }
            const realtimeStats = {queueStatsIds, queueId, agentsAvailable, contactsInQueue, agentsOnline,oldestContactAge,agentsNonProductive, agentsOnContacts,agentsStaffed };
            await insertOrUpdateRealtimeStats(conDB, realtimeStats);
    
        }
        await resetRealtimeStats(activeQueues, queueIds, conDB)
    }



async function insertOrUpdateRealtimeStats(conDB, realtimeStats) {
    const {queueStatsIds, queueId, agentsAvailable, contactsInQueue, agentsOnline,oldestContactAge,agentsNonProductive, agentsOnContacts,agentsStaffed } = realtimeStats;
        if (queueStatsIds?.includes(queueId)) {
            const updateQuery = `UPDATE Queue_Stats set AgentsAvailable = '${agentsAvailable}', ContactsInQueue = '${contactsInQueue}',
            AgentsOnline = '${agentsOnline}', OldestContactAge = '${oldestContactAge}', AgentsNonProductive = '${agentsNonProductive}',
            AgentsOnContact = '${agentsOnContacts}', AgentsStaffed = '${agentsStaffed}' where QueueId = '${queueId}'`;
            await getRecordFromRDS(conDB, updateQuery);
        }
        else {
            let insertQuery = `INSERT IGNORE INTO Queue_Stats (QueueId,AgentsAvailable,ContactsInQueue,AgentsOnContact,
                AgentsOnline,AgentsNonProductive,ContactsMissed,ContactsAbandoned,
                    ContactsHandled,AvgHandleTime,ContactsQueued,QueuedTime,AvgAbandonTime,QueueAnswerTime,AgentsStaffed,
                    OldestContactAge,AvgHoldTime,SLA30,SLA60,SLA120,SLA180,ContactsHandledIncoming,ContactsHandledOutbound,CallbackContactsHandled) 
                    VALUES('${queueId}','${agentsAvailable}', '${contactsInQueue}', '${agentsOnContacts}', '${agentsOnline}' ,
                    '${agentsNonProductive}','0', '0', '0', '0', '0','0', '0', '0','${agentsStaffed}',
                    '${oldestContactAge}', '0', '0', '0','0','0','0','0','0')`;
            await getRecordFromRDS(conDB, insertQuery);
            console.log(`insertOrUpdateRealtimeStats record inserted for queueId `, queueId);
        }
    }

    async function resetRealtimeStats(realtimeQueues, queueIds, conDB) {

        console.log(`resetRealtimeStats started queueIds ${queueIds} realtimeQueues ${realtimeQueues}`);
        let inActiveQueues = queueIds.filter(qId => !realtimeQueues.includes(qId));
    
        const updateQuery = `UPDATE Queue_Stats set AgentsAvailable = 0, ContactsInQueue = 0,
        AgentsOnline = 0, OldestContactAge = 0, AgentsNonProductive = 0,
        AgentsOnContact = 0, AgentsStaffed = 0 where QueueId = ?`;
        for (let index = 0; index < inActiveQueues.length; index++) {
            await getRecordFromRDS(conDB, updateQuery, inActiveQueues[index]);
        }
        console.log(`resetRealtimeStats ended`);
    }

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
        con.query(sql, queryFields, function(err, result, fields) {
            if (err) {
                console.log("Query failed", err);
                con.end(function(err) {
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
        let sql = `Select QueueId from Queue_Detail Where QueueType ='STANDARD'`;
        let getQueues = await getRecordFromRDS(conDB, sql);
        console.log({ getQueues });
        return await getRecordFromRDS(conDB, sql);
    }
    catch (error) {
        console.error(`[getQueues] `, error);
        return [];
    }
}



async function getQueuesFromStatstbl(conDB) {

    let resp = await getRecordFromRDS(conDB, 'Select QueueId from Queue_Stats');
    return resp.map((r) => { return r.QueueId; })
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
        ],
        Filters: {
            Channels: ["VOICE", "CHAT", "TASK"],
            Queues: queueIds
        },
        InstanceId: process.env.InstanceId,
        Groupings: ["QUEUE"],
    };

}