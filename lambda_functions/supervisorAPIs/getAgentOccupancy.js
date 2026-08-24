const { Console } = require('console');
const rds = require('rds');

exports.handler = async (event, context, callback) => {

    console.log("event", event);
    let UserId = event.headers.userid || event.headers.Userid;
    console.log("UserId: ", UserId);
    UserId = rds.decrypt(UserId);
    console.log("UserId: ", UserId);
    let superVisorName = event.queryStringParameters.username;
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    console.log("supervisor Name:", superVisorName, agentId);

    let response = rds.response;
    let connectionWithDB;
    let redisClient;
    try {

        redisClient = await rds.getCacheConnection(process.env.cacheURL);
        if (redisClient) {
            console.log('connection established');
            let occupancy = await getOccupancyFromCache(redisClient, UserId, agentId);
            await redisClient.quit();
            redisClient = null;
            console.log({ occupancy });
            if(occupancy){
                response.statusCode = 200;
                response.body = JSON.stringify({ "Occupancy": occupancy });
                callback(null, response);
            }else{
                console.log('connection failed with cache');
                connectionWithDB = await rds.createConnectionwithDB(UserId, false);

                await agentOccupancy(superVisorName, connectionWithDB, response);
            }
        }
        else {
            console.log('connection failed with cache');
            connectionWithDB = await rds.createConnectionwithDB(UserId, false);

            await agentOccupancy(superVisorName, connectionWithDB, response);
        }


    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);
    }
    finally {
        if (redisClient)
            await redisClient.quit();
        callback(null, response);
    }


};

async function agentOccupancy(superVisorName, connectionWithDB, response) {

    let field = [superVisorName, new Date()];
    let storeProcedure = `CALL Agents_Occupancy(?,?)`;
    let result = await rds.getRecordFromRDS(connectionWithDB, storeProcedure, field);
    await rds.endConnection(connectionWithDB);

    let requiredArray = result[0];
    let storeObject = requiredArray[0].Agents_Occupancy;
    console.log("storeObject: ", storeObject);
    storeObject = parseFloat(storeObject);
    console.log("parsedFloatValue: ", storeObject);
    response.statusCode = 200;
    response.body = JSON.stringify({ "Occupancy": storeObject.toFixed(2) });
    return response;
}
async function getOccupancyFromCache(redisClient, userId, supervisorId) {
    let routingProfiles = await getRoutingProfiles(redisClient, userId, supervisorId);
    console.log({ routingProfiles })
    if (routingProfiles.length > 0) {
        let key = userId + '_RoutingProfileStats';
        console.log({ key });
        let stats = await redisClient.get(key);
        console.log("Stats from Cache::",stats);
        if(stats){
            stats = JSON.parse(stats);
            console.log({ stats });
            stats = stats.filter(r => routingProfiles.includes(r.RoutingProfileId));
            let occupancy = 0;
            let count = 0;
            console.log({stats});
            stats.forEach(stat => {
            if (stat.occupancy) {
                console.log('Agent occupancy', stat.occupancy)
                occupancy = occupancy + parseFloat(stat.occupancy);
                count++;
                }
            });
            occupancy = (occupancy / count).toFixed(2);
            return occupancy;   
        }
    }
    return null;


}
async function getRoutingProfiles(redisClient, userId, supervisorId) {
    let routingProfiles = [];

    let data = await redisClient.get(`${supervisorId}_teamInfo`);
    if (data) {
         console.log({data});
        data = JSON.parse(data);
        
        routingProfiles = data.routingProfiles;
       
        if (routingProfiles)
            return routingProfiles;
    }
    routingProfiles = await getRoutingProfilesFromDB(userId, supervisorId);
    return routingProfiles;
}

async function getRoutingProfilesFromDB(userId, supervisorId) {
    try {
        let query = `SELECT Distinct RoutingProfileId from Users Where UserHierarchyGroupId 
        in(SELECT Distinct HierarchyId from Hierarchy_Path 
        WHERE HierarchyId = (SELECT UserHierarchyGroupId from Users where UserId = ? and isDeleted = 0 limit 1));`;

        let conDB = await rds.createConnectionwithDB(userId, false);
        let result = await rds.getRecordFromRDS(conDB, query, [supervisorId]);
        await rds.endConnection(conDB);
        console.log({ result });
        return result.map((r) => { return r.RoutingProfileId });

    }
    catch (error) {
        console.log(`error getRoutingProfilesFromDB `, error);
    }
}