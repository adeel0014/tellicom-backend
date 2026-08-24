const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log("Event:", event);

    const UserId = event.headers.userid || event.headers.Userid;
    console.log("userId: ", UserId);
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    console.log({ agentId });

    let response = rds.response;

    let con = await rds.createConnectionwithDB(UserId, true);
    let supervisorName = event.queryStringParameters.userName;
    let redisClient;


    try {
        redisClient = await rds.getCacheConnection(process.env.cacheURL);
        await weeklyData(supervisorName, con, redisClient, response, agentId);

    }
    catch (error) {
        console.log({
            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({
            response
        });
        callback(null, response);

    }
    finally {

        console.log({ response });
        if (redisClient) {
            await redisClient.quit();
        }
        await rds.endConnection(con);
        console.log("end connection ", con);
        callback(null, response);

    }

};

async function weeklyData(supervisorName, con, redisClient, response, agentId) {
    if (!supervisorName) {
        let error = new Error();
        error.status = 403;
        error.message = "cannot access without username";
        throw (error);

    }

    // check redis first if data already exists
    
    let resp = [];
    const key = `${agentId}_WeeklySummary`;
    if (redisClient) {
        console.log("Fetching data from redis with key : ", key);
        const agentQueuesInRedis = await redisClient.get(key);
        if (agentQueuesInRedis) {
            console.log("agentQueuesInRedis", agentQueuesInRedis);
          const weeklySummary = JSON.parse(agentQueuesInRedis);
            if (weeklySummary) {
                console.log('data returned from redis : ', weeklySummary);
                response.statusCode = 200;
                response.body = JSON.stringify(weeklySummary);
                return weeklySummary;
          }  
        }
    }


    console.log("supervisorName", supervisorName);
    let timezone = await rds.getTimezone(con);
    let timeNow = await rds.formatTimezone(timezone, new Date());
    let fetchDetails = `CALL Weekly_Summary(?,?)`;
    let field = [supervisorName, timeNow];

    const result = await rds.getRecordFromRDS(con, fetchDetails, field);
    let response_data = result[0];

    console.log("response_data", response_data);

    let today = new Date();
    let timeZoneFromDb = await rds.getTimezone(con)

    let zone = await rds.formatTimezone(timeZoneFromDb, today);
    console.log("zone: ", zone);

    let timeUnix = new Date(zone).setDate(new Date().getDate() - 7)
    let startDate = new Date(timeUnix).toLocaleString({ hour12: false, });
    startDate = formatDate(startDate);
    console.log("after format", startDate);

    for (let i = 0; i < 7; i++) {
        console.log("i:", i);
        let item = response_data.find(r => new Date(r.InitiationTimestamp).getDate() == new Date(startDate).getDate());
        console.log({ item });
        if (!item) {

            response_data.push({

                InitiationTimestamp: new Date(startDate).toISOString(),
                INBOUND_COUNT: 0,
                OUTBOUND_COUNT: 0,
                Abandoned_COUNT: 0
            })
        }
        startDate = new Date()
        startDate.setDate(startDate.getDate() - (7 - i));

    }
    response_data.sort(function(a, b) {
        // Turn your strings into dates, and then subtract them
        // to get a value that is either negative, positive, or zero.
        return new Date(a.InitiationTimestamp) - new Date(b.InitiationTimestamp);
    });
    resp = response_data.map((r) => {
        return {
            Inbound: r.INBOUND_COUNT,
            Outbound: r.OUTBOUND_COUNT,
            Abandoned: r.Abandoned_COUNT,
            InitiationTimestamp: r.InitiationTimestamp
        };
    })

    // save DB response to redis
    try {
    if (resp && redisClient) {
      await redisClient.set(key, JSON.stringify(resp));
      await redisClient.expire(key, 60 * 60 * 12); // expire after 12 hours
      console.log('data stored in redis with key : ', key);
    }
    } catch (err) {
        console.log('error while saving db response to redis : ',err);
    }

    response.statusCode = 200;
    response.body = JSON.stringify(resp);
    return resp;
}


function formatDate(date) {
    const d = new Date(date);
    let month = '' + (d.getMonth() + 1),
        day = '' + d.getDate(),
        year = d.getFullYear(),
        time = d.getHours(),
        minutes = `${d.getMinutes()<10?'0':''}${d.getMinutes()}`,
        seconds = d.getSeconds();
    if (month.length < 2)
        month = '0' + month;
    if (day.length < 2)
        day = '0' + day;
    return `${[year, month, day].join('-')} ${time}:${minutes}:${seconds}`;
}