const { ConnectClient, GetMetricDataV2Command } = require("@aws-sdk/client-connect");
const rds = require("rds");
const moment = require('rds/node_modules/moment-timezone');

const sleep = async (waitTimeInMs) => new Promise(resolve => setTimeout(resolve, waitTimeInMs));

exports.handler = async (event, context) => {
    try {

        const client = new ConnectClient();
        const db_creds = await rds.getSecret(process.env.secretName);
        let userId = process.env.customer_id;
        userId = rds.decrypt(userId);
        const conDB = await rds.createConnectionwithDB(JSON.parse(db_creds));
        let { EndTime, StartTime } = await setCurrentDateTime(conDB);
        let routingProfiles = await getHierarchyGroups(conDB);

        let routingProfileIds = routingProfiles.map((r) => { return r.RoutingProfileId });
        const iterations = Math.ceil(routingProfileIds.length / 100);
        let stats = [];
        for (let i = 0; i < iterations; i++) {
            let ids = routingProfileIds.splice(0, 100);
            // Define the metrics query for GetMetricDataV2
            const metricsQuery = getMetricsObject(ids, StartTime, EndTime);
            console.log("Metrics Params:", JSON.stringify(metricsQuery));
            // Fetch metrics using the GetMetricDataV2 API
            const command = new GetMetricDataV2Command(metricsQuery);
            const metricsData = await client.send(command);

            // Process and log the metrics data (replace this with your desired logic)
            console.log("Routing Profile Metrics Data:", JSON.stringify(metricsData, null, 2));
            await processMetricResults(routingProfiles, metricsData.MetricResults, stats, conDB);
            await resetMissingRoutingProfiles(ids, metricsData.MetricResults, conDB);
            await sleep(500);
        }
        await saveInCache(userId,stats);
        await rds.endConnection(conDB);
        // Return a success message
        return {
            statusCode: 200,
            body: 'Metrics fetched successfully.',
        };
    }
    catch (error) {
        // Log and return an error message
        console.error("Error while fetching RoutingProfile Metrics data:", error);
        return {
            statusCode: 500,
            body: 'Error fetching metrics.',
        };
    }
};


function getMetricsObject(routingProfileIds, StartTime, EndTime) {
    return {
        Metrics: [{
            Name: 'AGENT_OCCUPANCY'
        },
        {
            Name: 'AVG_HANDLE_TIME'
        }
        ],
        Filters: [{
            FilterKey: "ROUTING_PROFILE",
            FilterValues: routingProfileIds
        }],
        Groupings: ["ROUTING_PROFILE"],
        StartTime: new Date(StartTime),
        EndTime: new Date(EndTime),
        ResourceArn: process.env.InstanceArn,
    };
}

async function processMetricResults(routingProfiles, metricsData, cacheStats, conDB) {
    try {
        metricsData.forEach(element => {
            let rId = element.Dimensions.ROUTING_PROFILE;
            let values = {};
            getOccupancy(element, values);
            values.RoutingProfileId = element.Dimensions.ROUTING_PROFILE;
            values.Name = routingProfiles.find(r => r.RoutingProfileId == rId)?.Name;
            cacheStats.push(values);
        });
        for (const metric of metricsData) {
            let stats = metric;
            let query = `INSERT INTO RoutingProfileStats (RoutingProfileId, RoutingProfileName, AgentOccupancy,AvgHandleTime)
                      VALUES (?, ?, ?,?) ON DUPLICATE KEY UPDATE AgentOccupancy = ?, AvgHandleTime = ? , RoutingProfileName = ?;`;
    
            let rId = stats.Dimensions.ROUTING_PROFILE;
            let values = {};
            getOccupancy(stats, values);
            let name = routingProfiles.find(r => r.RoutingProfileId == rId)?.Name;
            await rds.getRecordFromRDS(conDB, query, [rId, name, values.occupancy, values.avgHandleTime, values.occupancy, values.avgHandleTime, name]);
        }
    } catch (error) {
        console.log("Error while processing metric results:", {error, routingProfiles, metricsData })
        throw error;
    }
}
async function getHierarchyGroups(conDB) {
    let query = 'SELECT RoutingProfileId, Name from Routing_Profile where isDeleted = 0';
    let result = await rds.getRecordFromRDS(conDB, query, []);
    return result;
}

async function resetMissingRoutingProfiles(routingProfileIds, activeRoutingProfiles, conDB) {
    try {
        activeRoutingProfiles = activeRoutingProfiles.map((r) => {
            return r.Dimensions.ROUTING_PROFILE;
        });
        const difference = routingProfileIds.filter(item => !activeRoutingProfiles.includes(item));
    
        let query = `UPDATE RoutingProfileStats SET AgentOccupancy = ?, AvgHandleTime = ?  WHERE RoutingProfileId IN (`;
        let fields = [null, null];
        difference.forEach(element => {
            query += '?, ';
            fields.push(element);
        })
        query = query.trim().slice(0, -1);
        query += ')';
        await rds.getRecordFromRDS(conDB, query, fields);
    } catch (error) {
        console.log("Error while resetting missing routing profiles:", {error, routingProfileIds, activeRoutingProfiles});
        throw error;
    }
}

function getOccupancy(stats, values) {

    for (const collection of stats.Collections) {
        let stat = collection;
        switch (stat.Metric.Name) {
            case 'AGENT_OCCUPANCY':
                values.occupancy = (Number(stat?.Value || 0) * 100).toFixed(2);
                break;
            case 'AVG_HANDLE_TIME':
                values.avgHandleTime = (Number(stat?.Value || 0)).toFixed(2);
                break;
            default:
            // code
        }
    }
}
async function setCurrentDateTime(conDB) {
    const timezone = await fetchTimezone(conDB);
    const customerDatetime = moment().tz(timezone).format();
    const customerHours = customerDatetime.split('T')[1].split(':')[0];
    const st = moment().subtract(customerHours, 'hours').set({ minute: 0, second: 0, millisecond: 0 });
    const EndTime = moment().toISOString();
    const StartTime = moment(st).toISOString();

    return { EndTime, StartTime };
}

async function fetchTimezone(conDB) {
    let resp = await rds.getRecordFromRDS(conDB, `SELECT * from Admin_Configurations_V2 where configName = 'Timezone'`);
    resp = resp[0].value;
    let timezone = resp.split('-')[1].trim();
    return timezone;
}

async function saveInCache(userId, stats) {
    try {
        const redisClient = await  rds.createRedisConnection(process.env.cacheURL, process.env.secretName);
        if (redisClient) {
            await redisClient.set(userId + '_RoutingProfileStats', JSON.stringify(stats));
            await redisClient.quit();
        }
    } catch (error) {
        console.log("Error while saving stats in cache:", {error, userId, stats});
        throw error;
    }
}