const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;
exports.handler = async (event, context, callback) => {
    console.log("Event Body:", event.body);
    const response = rds.response;
    try {
        // Validate request payload
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
            queueIds: Joi.array().items(Joi.string().required()).min(1).required()
        }).unknown(true);
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            console.log('Invalid payload provided', error.details);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
        }

        // Get stats
        conDB = await rds.createConnectionwithDB(value.userid, true);
        const [realtimeQueueStats, historicalQueueStats] = await Promise.all([
            getRealtimeStats(value.queueIds),
            getHistoricalStats(value.queueIds),
        ]);
        await rds.endConnection(conDB);
        const mergedStats = getAggregatedStatsSum(realtimeQueueStats, historicalQueueStats);
        response.body = JSON.stringify(mergedStats);
        response.statusCode = 200;
        callback(null, response);
    } catch (err) {
        console.log('Error to get & merge stats.', { err, event });
        response.statusCode = err.statusCode ? err.statusCode : 500;
        response.body = JSON.stringify('Internal server error.');
        callback(null, response);
    }
};

const getRealtimeStats = async (queueIds) => {
    try {
        const query = `SELECT QueueId, 
                    MAX(AgentsAvailable) AS AgentsAvailable, 
                    SUM(ContactsInQueue) AS ContactsInQueue, 
                    MAX(AgentsOnContact) AS AgentsOnContact, 
                    MAX(AgentsOnline) AS AgentsOnline, 
                    MAX(AgentsNonProductive) AS AgentsNonProductive
                FROM Queue_Stats_Realtime
                WHERE QueueId IN (?);`;
        return await rds.getRecordFromRDS(conDB, query, [queueIds]);
    } catch (error) {
        console.log('Error to get realtime stats: ', { error, queueIds });
        throw error;
    }
};

const getHistoricalStats = async (queueIds) => {
    try {
        const query = `SELECT QueueId,
                    SUM(AvgHandleTime * ContactsHandled) / NULLIF(SUM(ContactsHandled), 0) AS WeightedAvgHandleTime,
                    SUM(ContactsMissed) AS ContactsMissed,
                    SUM(ContactsAbandoned) AS ContactsAbandoned,
                    SUM(ContactsHandled) AS ContactsHandled,
                    SUM(ContactsHandledIncoming) AS ContactsHandledIncoming,
                    SUM(ContactsHandledOutbound) AS ContactsHandledOutbound,
                    SUM(CallbackContactsHandled) AS CallbackContactsHandled,
                    SUM(API_Contacts_Handled_Inbound) AS API_Contacts_Handled_Inbound,
                    SUM(API_Contacts_Handled_Outbound) AS API_Contacts_Handled_Outbound
                FROM Queue_Stats
                WHERE QueueId IN (?)
                GROUP BY QueueId;`;
        return await rds.getRecordFromRDS(conDB, query, [queueIds]);
    } catch (error) {
        console.log('Error to get historical stats: ', { error, queueIds });
        throw error;
    }
};

const getAggregatedStatsSum = (realtimeStats, historicalStats) => {
    try {
        // Initialize an object to hold the summed stats
        const summedStats = {
            // Realtime
            AgentsLoggedIn: 0,
            AgentsReady: 0,
            AgentsNotReady: 0,
            AgentsBusy: 0,
            WaitingContacts: 0,
            // Historical
            ContactsMissed: 0,
            ContactsAbandoned: 0,
            ContactsAnswered: 0,
            ContactsOffered: 0,
            AverageHandleTime: 0,
            Inbound: 0,
            Outbound: 0,
            Callback: 0
        };

        // Sum the real-time stats
        realtimeStats.forEach(realtime => {
            summedStats.AgentsLoggedIn += Number(realtime?.AgentsOnline || 0);
            summedStats.AgentsReady += Number(realtime?.AgentsAvailable || 0);
            summedStats.AgentsNotReady += Number(realtime?.AgentsNonProductive || 0);
            summedStats.AgentsBusy += Number(realtime?.AgentsOnContact || 0);
            summedStats.WaitingContacts += Number(realtime?.ContactsInQueue || 0);
        });

        // Sum the historical stats
        historicalStats.forEach(historical => {
            summedStats.ContactsMissed += Number(historical?.ContactsMissed || 0);
            summedStats.ContactsAbandoned += Number(historical.ContactsAbandoned || 0);
            summedStats.AverageHandleTime += Number(historical.WeightedAvgHandleTime || 0);
            summedStats.ContactsAnswered += Number(historical.ContactsHandled || 0);
            summedStats.ContactsOffered += Number(historical.ContactsHandled || 0) + Number(historical.ContactsAbandoned || 0);
            summedStats.Inbound += Number(historical.ContactsHandledIncoming || 0) + Number(historical.API_Contacts_Handled_Inbound || 0);
            summedStats.Outbound += Number(historical.ContactsHandledOutbound || 0) + Number(historical.API_Contacts_Handled_Outbound || 0);
            summedStats.Callback += Number(historical.CallbackContactsHandled || 0);
        });
        summedStats.AverageHandleTime = summedStats.AverageHandleTime.toFixed(2);
        return summedStats;
    } catch (error) {
        console.log('Error to aggregate & merge stats: ', {error, realtimeStats, historicalStats});
        throw error;
    }
};