const rds = require("rds");
const moment = require("rds/node_modules/moment");


exports.handler = async (event, context, callback) => {
    console.log("Events:", event);

    const UserId = event.headers.userid || event.headers.Userid;
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    const agentName = event["requestContext"]["authorizer"]["userName"];
    console.log({ agentName });

    const InitiationTimestamp = event.queryStringParameters.datetime;
    let timezone = event.queryStringParameters.timezone;
    console.log("Timezone type",typeof timezone === 'string')
    if(!timezone || timezone === 'undefined'){
        console.log("getting timezone from DB::");
        const conDB = await rds.createConnectionwithDB(UserId, true);
        timezone = await rds.getTimezone(conDB);
        await rds.endConnection(conDB);
    } else {
        timezone = getCustomerTimezone(timezone);
    }
    console.log("InitiationTimestamp: ", InitiationTimestamp);
    const time = event.queryStringParameters.time;
    console.log({ time });
    const response = rds.response;
    const currentDay = event.queryStringParameters.currentDay;

    try {
        let fetchingNPS;
        if (currentDay == 'true') {
            fetchingNPS = await getCurrentDayNps(timezone, UserId, agentId);
        }
        else {
            fetchingNPS = await getNPS(UserId, agentId, InitiationTimestamp, time);
        }
        console.log('sending response');
        response.statusCode = 200;
        response.body = JSON.stringify(fetchingNPS);
        callback(null, response);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        callback(null, response);
    }

};
async function getNPS(UserId, agentId, InitiationTimestamp, time) {
    const conDB = await rds.createConnectionwithDB(UserId, true,'IQ');
    console.log("Getting values from db");
    const sql = `SELECT QueueName, ContactId AS FeedbackId, Feedback AS Score
           FROM Reporting_Call_Detail 
           WHERE UserId = ?
           AND InitiationTimestamp BETWEEN ? AND ?
           AND Feedback IS NOT NULL
           AND Feedback <> 'Null';`;

    const segObjforscore = {};
    const result = await rds.getRecordFromRDS(conDB, sql, [agentId,InitiationTimestamp, time]);
    await rds.endConnection(conDB);

    console.log({ result });
    let sum = 0;
    // total Records Found
    sum = result.length;
    result.forEach((r) => {
        // if (r.QueueName)
        if (r.Score >= 0 && r.Score <= 10)
            if (segObjforscore[r.QueueName] == undefined) {
                segObjforscore[r.QueueName] = [];
                segObjforscore[r.QueueName].push(r.Score);
            }
            else {
                segObjforscore[r.QueueName].push(r.Score);
            }
    });
    const keys = Object.keys(segObjforscore);
    console.log("Keys:", keys);
    const map = {};
    const scorebreak = [];
    keys.forEach((k) => {
        const reducedMap = segObjforscore[k].reduce(function (prev, cur) {
            prev[cur] = (prev[cur] || 0) + 1;
            console.log("PREV", prev);
            return prev;
        }, {});
        map[k] = reducedMap;
        scorebreak.push({
            name: k,
            values: reducedMap,
        });
    });
    const counter = {};
    const offered = [];
    result.forEach(function (obj) {
        const key = obj.QueueName;
        counter[key] = (counter[key] || 0) + 1;
    });

    for (const [key, value] of Object.entries(counter)) {
        offered.push({
            QueueName: `${key}`,
            Count: `${value}`
        });
    }

    return {
        status: 200,
        message: "success",
        TotalNumberOfCalls: sum,
        NumberOfOfferedCalls: offered,
        ScoreBreakdown: scorebreak,
    };
}

async function getCurrentDayNps(timezone, UserId, agentId) {
    let conDB;
    try {
        let nps = await getStatsFromRedis(agentId);
        if (!nps) {

            let today = await formatTimezone(timezone, new Date());
            today = moment(today).format("YYYY-MM-DD");
            conDB = await rds.createConnectionwithDB(UserId, true,'IQ');
            const sql = `SELECT COUNT(*) AS count,
                 CASE
                     WHEN feedback <= 6 THEN 'Demotors'
                     WHEN feedback = 7 or feedback = 8 THEN 'Passive'
                     WHEN feedback >= 9 THEN 'Promotors'
                 END AS feedback_category
                 FROM Call_Detail
                 WHERE InitiationTimestamp >= ?
                 AND UserId = ?
                 AND feedback IS NOT NULL
                 GROUP BY feedback_category;`;
            const resp = await rds.getRecordFromRDS(conDB, sql, [today, agentId]);
            rds.endConnection(conDB);
            conDB = null;
            console.log({ resp });

            if (resp && resp.length > 0) {

                nps = { promoters: 0, demoters: 0, passives: 0, totalSurveys: 0 };
                resp.forEach(feedback => {
                    if (feedback.feedback_category == 'Promotors') {
                        nps.promoters = feedback.count;
                    }
                    if (feedback.feedback_category == 'Demotors') {
                        nps.demoters = feedback.count;
                    }
                    if (feedback.feedback_category == 'Passive') {
                        nps.passives = feedback.count;
                    }
                });
                nps.totalSurveys = nps.promoters + nps.demoters + nps.passives

            }
            else nps = resp;
            await updateCache(nps, agentId, timezone);
        }
        console.log({ nps });
        return nps;
    }
    catch (error) {
        console.log({ error });
        if (conDB)
            rds.endConnection(conDB);
    }
}

async function getStatsFromRedis(agentId) {

    let client;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);
        if (!client) return null;
        const redisKey = `${agentId}_NPS`;
        let redisNPS = await client.get(redisKey);
        await client.quit();
        if (redisNPS) {
            redisNPS = JSON.parse(redisNPS);
            console.log("redisNPS: ", redisNPS);
            return redisNPS;
        }
        return null;
    }
    catch (err) {
        console.log("Error occurred while getting values from NPS: ", err);
        throw new Error;
    }

}
async function formatTimezone(timezone, datetime) {
    try {
        if (datetime == null) {
            return null;
        }
        datetime = moment(datetime).tz(timezone).format();
        const date = datetime.split('T')[0];

        datetime = date + ' 00:00:00';
        return datetime;

    }
    catch (err) {
        console.log("error in formating the timezone", err);
        return null;
    }
}

function getCustomerTimezone(time) {
    const timezone = time.split('-')[1].trim();
    console.log("timezone split: ", timezone);
    return timezone;

}


async function updateCache(data, agentId, timezone) {
    let client = null;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);

        const redisKey = `${agentId}_NPS`;
        await client.set(redisKey, JSON.stringify(data));
        console.log({ data });
        const EXPIRY_IN_SECONDS = getExpiry(timezone);
        await client.expire(redisKey, EXPIRY_IN_SECONDS);

        await client.quit();

    }
    catch (err) {
        if (client)
            await client.quit();
        console.log("Error occurred while settings values in cache: ", err);
        throw new Error;
    }

}
function getExpiry(timezone) {

    const currentTime = moment().tz(timezone);
    const startOfNextDay = currentTime.clone().add(1, 'day').startOf('day');
    const durationInSeconds = startOfNextDay.diff(currentTime, 'seconds');
    console.log(durationInSeconds);
    return durationInSeconds;
}

