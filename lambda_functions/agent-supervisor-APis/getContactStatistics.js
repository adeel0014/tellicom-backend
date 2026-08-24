const rds = require("rds");
const moment = require("rds/node_modules/moment");


exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    let conDB, finalResponse;
    let response = rds.response;
    let stats = null;
    try {

        const agentId = event["requestContext"]["authorizer"]["agentId"];
        const agentName = event["requestContext"]["authorizer"]["userName"];
        console.log({ agentName });
        const userId = event.headers.userid;
        let { Voice, Chat, Email, Twitter, SMS } = getObjectForChannels();

        console.log(`Fetching data from cache`);
        stats = await getStatsFromRedis(agentId);
        if (stats) {
            console.log("response from cache: ", JSON.stringify(stats));
            sendResponse(response, stats, callback)
            return
        }
        if (stats == null) {
            console.log(`Fetching data from database`);
            conDB = await rds.createConnectionwithDB(userId, true);
            const timezone = await rds.getTimezone(conDB);
            const statsObj = {agentId, Voice, Chat, Email, Twitter, SMS};
            stats = await fetchCallStats(conDB, timezone, statsObj);
            console.log({ stats });
            await rds.endConnection(conDB);
            let { responseCallStatsObject, responseChatStatsObject, responseEmailStatsObject, responseTwitterStatsObject, responseSMSStatsObject } = getContactStatObject(Voice, Chat, Email, Twitter, SMS);
            finalResponse = {
                ContactStatistics: {
                    Voice: responseCallStatsObject,
                    Chat: responseChatStatsObject,
                    Email: responseEmailStatsObject,
                    Twitter: responseTwitterStatsObject,
                    SMS: responseSMSStatsObject,
                }
            };

            console.log('Final response: ', JSON.stringify(finalResponse))
            await setStats(`${agentId}_ContactStatsWidget`, JSON.stringify(finalResponse), timezone);
            await sendResponse(response, finalResponse, callback);
        }

    } catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);
    }
};

async function sendResponse(response, data, callback) {
    response.statusCode = 200;
    response.body = JSON.stringify(data);
    callback(null, response);
}

function getObjectForChannels() {
    let Voice = {
        Handled: 0,
        Missed: 0,
        Transferred: 0,
        CallsConsult: 0,
        Conference: 0,
        slaMet: 0,
        lastTalkTime: 0,
    };
    let Chat = {
        Missed: 0,
        Handled: 0,
        Transferred: 0,
        Conference: 0,
    };
    let Email = {
        Missed: 0,
        Handled: 0,
        Transferred: 0,
        Conference: 0,
    };
    let Twitter = {
        Missed: 0,
        Handled: 0,
        Transferred: 0,
        Conference: 0,
    };
    let SMS = {
        Missed: 0,
        Handled: 0,
        Transferred: 0,
        Conference: 0,
    };
    return { Voice, Chat, Email, Twitter, SMS };
}

function getContactStatObject(Voice, Chat, Email, Twitter, SMS) {
    let responseCallStatsObject = [
        { Handled: Voice.Handled },
        { Missed: Voice.Missed },
        { Transferred: Voice.Transferred },
        { Consult: Voice.CallsConsult },
        { Conference: Voice.Conference },
    ];
    let responseChatStatsObject = [
        { Handled: Chat.Handled },
        { Missed: Chat.Missed },
        { Transferred: Chat.Transferred },
        { Conference: Chat.Conference },
    ];
    let responseEmailStatsObject = [
        { Handled: Email.Handled },
        { Missed: Email.Missed },
        { Transferred: Email.Transferred },
        { Conference: Email.Conference },
    ];
    let responseTwitterStatsObject = [
        { Handled: Twitter.Handled },
        { Missed: Twitter.Missed },
        { Transferred: Twitter.Transferred },
        { Conference: Twitter.Conference },
    ];
    let responseSMSStatsObject = [
        { Handled: SMS.Handled },
        { Missed: SMS.Missed },
        { Transferred: SMS.Transferred },
        { Conference: SMS.Conference },
    ];
    return { responseCallStatsObject, responseChatStatsObject, responseEmailStatsObject, responseTwitterStatsObject, responseSMSStatsObject };
}

async function fetchCallStats(conDB, timezone, statsObj) {
    try {
        const { agentId, Voice, Chat, Email, Twitter, SMS } = statsObj;

        const formatedTime = await formatTimezone(timezone, new Date());
        console.log("formated Timezone in getCallStats: ", formatedTime);

        const queryToFetchCallStats = `SELECT 
            InitiationMethod,
            CallType,
            ContactId,
            Channel,
            SubType,
            ConnectedToAgentTimestamp
            FROM Call_Detail            
            WHERE UserId = ?
            AND InitiationTimestamp > ? and ConnectedToAgentTimestamp IS NOT null`;
        let resultOfCallStats = await rds.getRecordFromRDS(conDB, queryToFetchCallStats, [agentId, formatedTime]);
        console.log("resultOfCallStats", resultOfCallStats);

        setValues(resultOfCallStats, Voice, Email, Chat, Twitter, SMS);

        const queryToFetchMissedCallStats = `Select  COUNT(*) AS ContactCount, CurrentContactState, ContactId, CurrentContactChannel from User_Event_Detail ued
            where ued.CurrentContactState = "MISSED" and ued.CurrentStateType = "ROUTABLE" and ued.EventTimeStamp > ? and ued.UserId = ?
            group by ued.ContactId;`;
        let resultOfMissedCallStats = await rds.getRecordFromRDS(conDB, queryToFetchMissedCallStats, [formatedTime, agentId]);
        console.log("resultOfMissedCallStats", resultOfMissedCallStats);

        await Promise.all(resultOfMissedCallStats.map(async (item) => {
            if (item.CurrentContactChannel === 'VOICE') {
                Voice.Missed += item['ContactCount'];
            }
            else if (item.CurrentContactChannel === 'CHAT') {
                Chat.Missed += item['ContactCount'];
            }
            else if (item.CurrentContactChannel === 'TASK') {
                const channel = await determineMissedTaskChannel(conDB, item);
                if (channel === 'EMAIL') {
                    Email.Missed += item['ContactCount'];
                } else if (channel === 'TWITTER') {
                    Twitter.Missed += item['ContactCount'];
                }
            }
            else if (item.CurrentContactChannel === 'SMS') {
                SMS.Missed += item['ContactCount'];
            }
        }));
        console.log("resultOfCallStats", resultOfCallStats);
        return resultOfCallStats;
    } catch (error) {
        console.log("Error while fetching call stats:", error);
        throw error;
    }

}

function processVoiceChannel(data, Voice) {
    if (data.CallType === "transfer") {
        Voice.Transferred++;
        return;
    }
    if (data.CallType === "consult") {
        Voice.Handled++;
        return;
    }
    if (data.CallType === "conference") {
        Voice.Conference++;
        return;
    }
    Voice.Handled++;
}

function processEmailChannel(data, Email) {
    if (data.CallType === "transfer") {
        Email.Transferred++;
        return;
    }
    if (data.InitiationMethod != 'OUTBOUND') {
        Email.Handled++;
        return;
    }
    if (data.InitiationMethod === 'OUTBOUND' && data.SubType === "connect:Email") {
        Email.Handled++;
    }
}

function processTwitterChannel(data, Twitter) {
    if (data.CallType === "transfer") {
        Twitter.Transferred++;
        return;
    }
    if (data.InitiationMethod != 'OUTBOUND') {
        Twitter.Handled++;
    }
}

function routeChannelData(data, Voice, Email, Chat, Twitter, SMS) {
    if (data.Channel === "VOICE") {
        processVoiceChannel(data, Voice);
        return;
    }
    if (data.Channel === "EMAIL" || data.Channel === "TASK") {
        processEmailChannel(data, Email);
        return;
    }
    if (data.Channel === "TWITTER" || data.Channel === "TASK") {
        processTwitterChannel(data, Twitter);
        return;
    }
    if (data.Channel === "SMS") {
        SMS.Handled++;
        return;
    }
    Chat.Handled++;
}

function setValues(resultOfCallStats, Voice, Email, Chat, Twitter, SMS) {
    if (resultOfCallStats.length === 0) return;
    
    resultOfCallStats.forEach((data) => {
        console.log("data while setting values: ", data);
        routeChannelData(data, Voice, Email, Chat, Twitter, SMS);
    });
}

async function formatTimezone(timezone, datetime) {
    try {
        if (datetime == null) {
            console.log("in format timezone", datetime);
            return null;
        }
        datetime = moment(datetime).tz(timezone).format();
        let date = datetime.split('T')[0];

        datetime = date + ' 00:00:00';
        return datetime;

    }
    catch (err) {
        console.log("error in formating the timezone", err);
        return null;
    }
}

async function getStatsFromRedis(agentId) {
    let client = null;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);
        const key = `${agentId}_ContactStatsWidget`;
        let redisStats = await client.get(key);
        await client.quit();

        if (redisStats) {
            redisStats = JSON.parse(redisStats);
            console.log("redisStats: ", redisStats);
        }
        return redisStats;

    }
    catch (err) {
        console.log("Error occurred while getting values from redis: ", err);
        if (client)
            await client.quit();
        throw err;
    }
}

async function setStats(key, data, timezone) {
    let client = null;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);
        let expiry_time = getExpiry(timezone);
        await client.set(key, data);
        await client.expire(key, expiry_time);
        await client.quit();
    }
    catch (err) {
        console.log("Error occurred while getting values from redis: ", err);
        if (client)
            await client.quit();
        throw err;
    }
}
function getExpiry(timezone) {
    const currentTime = moment().tz(timezone);
    const startOfNextDay = currentTime.clone().add(1, 'day').startOf('day');
    const durationInSeconds = startOfNextDay.diff(currentTime, 'seconds');
    console.log(durationInSeconds);
    return durationInSeconds;
}

const determineMissedTaskChannel = async (conDB, item) => {
    try {
        const channelSql = `select Channel from Call_Detail where ContactId = '${item.ContactId}';`;
        const result = await rds.getRecordFromRDS(conDB, channelSql);
        return result[0]?.Channel || null;
    } catch (error) {
        console.log("Error while determining missed task channel:", error);
        throw error;
    }
};