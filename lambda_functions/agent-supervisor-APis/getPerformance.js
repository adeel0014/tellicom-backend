const rds = require('rds');
const moment = require('rds/node_modules/moment-timezone');

exports.handler = async (event, context, callback) => {
    let resp = rds.response;
    const UserId = event.headers.userid || event.headers.Userid;
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    const agentName = event["requestContext"]["authorizer"]["userName"];
    console.log({ agentName });
    try {
        let performance_response = null;
        if (!UserId) {
            resp.statusCode = 404;
            resp.body = JSON.stringify({ message: "User ID not found" });
        }
        else {
            console.log('fetching data from cache');
            performance_response = await getDataFromCache(agentId);
            if (!performance_response) {
                let conDB = await rds.createConnectionwithDB(UserId, true);
                let today = new Date();
                let timezone = await rds.getTimezone(conDB);
                console.log({ timezone });
                let timezone_date = await rds.formatTimezone(timezone, today);

                performance_response = await getPerformanceData(conDB, agentId, timezone_date);
                await updateCache(performance_response, agentId, timezone)
            }
        }
        resp.statusCode = 200;
        resp.body = JSON.stringify(performance_response);
        callback(null, resp);
    }
    catch (error) {
        console.log({ error });
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify(error);
        console.log({
            resp
        });
        callback(null, resp);
    }
};

const CHANNEL_PROPERTY_MAP = {
    'Chat': 'Chat',
    'EMAIL': 'Email',
    'Voice': 'Voice',
    'Twitter': 'Twitter',
    'SMS': 'SMS'
};

const ACCUMULATIVE_CHANNELS = { 'Chat': true, 'Twitter': true, 'SMS': true };

function updateChannelCount(obj, channel, count) {
    const property = CHANNEL_PROPERTY_MAP[channel];
    if (!property) return;

    if (ACCUMULATIVE_CHANNELS[channel]) {
        obj[property] = obj[property] > 0 ? obj[property] + count : count;
    } else {
        obj[property] = count;
    }
}

function formatDateString(date) {
    return date.toISOString().split('.')[0].split('T')[0];
}

function reverseObjectKeys(obj) {
    const reversedKeys = Object.keys(obj).reverse();
    const reversedObject = {};
    for (const key of reversedKeys) {
        reversedObject[key] = obj[key];
    }
    return reversedObject;
}

async function getPerformanceData(conDB, agentId, timezone) {

    let response_data = await getDatafromQuery(agentId, conDB, timezone);
    await rds.endConnection(conDB);

    let responseObject = await initializingObject(timezone);

    for (const data of response_data) {
        const dateString = formatDateString(data.selected_date);
        console.log(dateString);

        const obj = responseObject[dateString];
        console.log({ obj, length: response_data.length })
        if (!obj) continue;

        updateChannelCount(obj, data.Channel, data.Count);
    }
    
    const reversedObject = reverseObjectKeys(responseObject);
    console.log("Response: ", reversedObject);
    return reversedObject;
}


async function getDataFromCache(agentId) {

    let client;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);
        if(!client) return null;
        const redisKey = `${agentId}_WeeklyPerformance`;
        let resp = await client.get(redisKey);
        await client.quit();
        if (resp) {
            resp = JSON.parse(resp);
            console.log("redis response: ", resp);
        }
        return resp;
    }
    catch (err) {
        if (client)
            await client.quit();
        console.log("Error occurred while getting values from cache: ", err);
        throw new Error;
    }

}

async function updateCache(data, agentId, timezone) {
    let client = null;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);

        const redisKey = `${agentId}_WeeklyPerformance`;
        await client.set(redisKey, JSON.stringify(data));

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

async function getDatafromQuery(agentId, conDB, zone) {
    console.log("in query function");
    let query = `SELECT 
    DATE(CD.InitiationTimestamp) AS selected_date,
    CASE
    WHEN CD.Channel IN ('VOICE') THEN 'Voice'
    WHEN CD.Channel = 'SMS' THEN 'SMS'
    WHEN CD.ContactChannel = 'CHAT' THEN 'Chat'
    WHEN CD.Channel = 'TWITTER' THEN 'Twitter'
    ELSE CD.Channel END AS Channel,
    COUNT(CD.Channel) As Count
  FROM Reporting_Call_Detail CD
  WHERE CD.UserId = ?
  AND CD.InitiationTimestamp >= ? - INTERVAL 8 DAY
  AND CD.InitiationTimestamp < ?
  GROUP BY 
  DATE(CD.InitiationTimestamp),
  CD.Channel`;
    zone = zone.split(' ')[0];
    let response_data = await rds.getRecordFromRDS(conDB, query, [agentId, zone, zone]);
    console.log("DATAAAA:", response_data, typeof response_data);

    return response_data;
}

async function initializingObject(zone) {

    let responseObject = {};

    console.log("zone: ", zone);
    zone = zone.split(' ')[0];
    console.log("zone: ", zone);
    for (let i = 1; i < 8; i++) {
        let cd = moment(zone).subtract(i, 'd').format('YYYY-MM-DD');
        responseObject[cd] = {
            Chat: 0,
            Email: 0,
            Voice: 0,
            Twitter: 0,
            SMS: 0
        }
    }
    console.log("response OBJECTTT:", responseObject);
    return responseObject;
}

function getExpiry(timezone) {

    const currentTime = moment().tz(timezone);
    console.log('start of day');
    const startOfNextDay = currentTime.clone().add(1, 'day').startOf('day');
    const durationInSeconds = startOfNextDay.diff(currentTime, 'seconds');
    console.log(durationInSeconds);
    return durationInSeconds;
}
