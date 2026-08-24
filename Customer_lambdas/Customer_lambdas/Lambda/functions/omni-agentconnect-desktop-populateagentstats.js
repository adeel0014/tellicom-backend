const rds = require("rds");
const moment = require('rds/node_modules/moment-timezone');
const { ConnectClient, GetMetricDataV2Command } = require("@aws-sdk/client-connect");
const connectClient = new ConnectClient();
let conDB;
exports.handler = async (event, context) => {
    try {
        const db_creds = await rds.getSecret(process.env.secretName);
        conDB = await rds.createConnectionwithDB(JSON.parse(db_creds));
        const dateTimeResult = await getCurrentDateTime();
        if (!dateTimeResult?.startTime || !dateTimeResult.endTime) {
            await rds.endConnection(conDB);
            return { statusCode: 400, message: "Exception while fetching current date time." };
        }
        const agentIds = await getTodaysLoggedInAgents(dateTimeResult.currentDate);
        await rds.endConnection(conDB);
        if (!agentIds?.length) {
            return { statusCode: 400, message: "No agents found." };
        }
        const batchSize = 100;
        const agentIdBatches = createAgentIdBatches(agentIds, batchSize);
        for await (const agentIdBatch of agentIdBatches) {
            // Prepare metric parameters for the current batch
            const metricParams = getMetricParams(agentIdBatch, dateTimeResult);
            // Fetch metrics using the GetMetricDataV2 API
            const command = new GetMetricDataV2Command(metricParams);
            const metricsData = await connectClient.send(command);
            if (metricsData.MetricResults) {
                // Process the fetched metric results
                await processAndSaveAgentStats(metricsData.MetricResults, db_creds);
            }
            await sleep(500);
        }
        // Return a success message
        return {
            statusCode: 200,
            message: "Agent Stats Fetched Successfully!"
        };
    }
    catch (error) {
        // Log and return an error message
        console.error('Error Fetching Agent Metrics:', error);
        return {
            statusCode: 500,
            message: "Error processing the request"
        };
    }
};

const sleep = async (waitTimeInMs) => new Promise(resolve => setTimeout(resolve, waitTimeInMs));

const createAgentIdBatches = (agentIds, batchSize) => {
    try {
        const batches = [];
        for (let i = 0; i < agentIds.length; i += batchSize) {
            batches.push(agentIds.slice(i, i + batchSize));
        }
        return batches;
    } catch (error) {
        console.log("Error while creating agent id batches:", {
            error: error, 
            agentIdsLength: agentIds.length,
            batchSize: batchSize}
        );
        throw error;
    }
};

const getMetricParams = (agentIds, dateTimeResult) => {
    return {
        Metrics: [
            {
                Name: "AVG_AFTER_CONTACT_WORK_TIME"
            },
            {
                Name: "AGENT_OCCUPANCY"
            },
            {
                Name: "AVG_HANDLE_TIME"
            },
            {
                Name: "CONTACTS_HANDLED"
            },
            {
                Name: "AGENT_NON_RESPONSE"
            }
        ],
        Filters: [{
            FilterKey: "AGENT",
            FilterValues: agentIds
        }],
        Groupings: ["AGENT"],
        StartTime: dateTimeResult.startTime,
        EndTime: dateTimeResult.endTime,
        ResourceArn: process.env.instanceARN
    };
};

const processAndSaveAgentStats = async (agentStats, dbCredentials) => {
    try {
        const rows = agentStats.map((stats) => {
            const agentId = stats.Dimensions.AGENT;
            const values = {};
            getAgentStats(stats, values);
            // Prepare values for bulk insertion
            return [
                agentId,
                values.avgHandledTime,
                values.avgACW,
                values.agentOccupancy,
                values.contactsHandled,
                values.missedContacts,
            ];
        });
        // Prepare the bulk SQL upsert query
        const bulkUpsertSql = `INSERT INTO Agent_Stats 
            (UserId, AvgHandledTime, AvgACW, AgentOccupancy, ContactsHandled, MissedContacts)
            VALUES ${rows.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}
            ON DUPLICATE KEY UPDATE
                AvgHandledTime = VALUES(AvgHandledTime),
                AvgACW = VALUES(AvgACW),
                AgentOccupancy = VALUES(AgentOccupancy),
                ContactsHandled = VALUES(ContactsHandled),
                MissedContacts = VALUES(MissedContacts)`;
        // Flatten the rows array into a single array of values
        const flattenedFields = rows.flat();
        
        // Execute the bulk query
        conDB = await rds.createConnectionwithDB(JSON.parse(dbCredentials));
        await rds.getRecordFromRDS(conDB, bulkUpsertSql, flattenedFields);
        await rds.endConnection(conDB);
    } catch (error) {
        console.log("Error while inserting/updating agent metrics in DB:", {error, agentStats});
        throw error;
    }
};

const getAgentStats = (stats, values) => {
    try {
        stats.Collections.forEach((stat) => {
            switch (stat.Metric.Name) {
                case 'AVG_HANDLE_TIME':
                    values.avgHandledTime = Math.round(Number(stat?.Value || 0));
                    break;
                case 'AVG_AFTER_CONTACT_WORK_TIME':
                    values.avgACW = Math.round(Number(stat?.Value || 0));
                    break;
                case 'AGENT_OCCUPANCY':
                    values.agentOccupancy = (Number(stat?.Value || 0) * 100).toFixed(2);
                    break;
                case 'CONTACTS_HANDLED':
                    values.contactsHandled = stat.Value ? stat.Value : null;
                    break;
                case 'AGENT_NON_RESPONSE':
                    values.missedContacts = stat.Value ? stat.Value : null;
                    break;
                default:
                    return false;
            }
        });
    } catch (error) {
        console.log("Error while extracting agent stats:", {error, stats});
        throw error;
    }
};

const getTodaysLoggedInAgents = async (currentDate) => {
    try {
        const startOfDay = moment(currentDate).startOf('day').format('YYYY-MM-DD HH:mm:ss');
        const endOfDay = moment(currentDate).endOf('day').format('YYYY-MM-DD HH:mm:ss');
        const query = `SELECT ed.UserId as agentId 
                       FROM User_Event_Detail_Realtime ed 
                       JOIN Users u ON ed.UserId = u.UserId
                       WHERE ed.EventTimeStamp BETWEEN '${startOfDay}' AND '${endOfDay}'`;
        const agentIdsResult = await rds.getRecordFromRDS(conDB, query);
        if (!agentIdsResult?.length) {
            console.log("No Logged-in Agent found!");
            return [];
        }
        return agentIdsResult.map(agent => agent.agentId);
    } catch (error) {
        console.log("Error while fetching Logged-in agent ids:", {error, currentDate});
        throw error;
    }
};

const getCurrentDateTime = async () => {
    try {
        // fetch timeZone
        const timezoneQuery = `SELECT * FROM Admin_Configurations_V2 WHERE configName = 'Timezone'`;
        const timezoneResult = await rds.getRecordFromRDS(conDB, timezoneQuery);
        if (!timezoneResult[0]?.value) {
            console.log("Timezone not found in DataBase!");
            throw new Error("Timezone not found!");
        }
        const timezone = timezoneResult[0]?.value.split('-')[1].trim();
        const currentDateTime = moment.tz(timezone);
        const startOfDay = currentDateTime.clone().startOf("day").toDate();
        const roundedEndTime = roundToFiveMinutes(currentDateTime.toDate());

        // Check if StartTime and EndTime are the same
        if (startOfDay.getTime() === roundedEndTime.getTime()) {
            /**
             * If StartTime and EndTime are equal, the GetMetricDataV2Command will throw an exception.
             * Adding 5 minutes to EndTime when they are the same will push EndTime into the future, potentially causing an exception.
             * Subtracting 5 minutes from StartTime will result in querying historical data that might have already been processed, leading to duplicate or outdated stats.
             * In cases where StartTime and EndTime are very close or equal, ensure the time range is valid and recent to avoid fetching previously published stats.
             * In this case we need skip getting stats
             */
            return { endTime: null, startTime: null };
        }
        return { endTime: roundedEndTime, startTime: startOfDay, currentDate: currentDateTime };
    } catch (error) {
        console.log("Error while setting current date:", error);
        throw error;
    }
};

// Round the start and end times to the nearest multiple of 5 minutes, ignoring seconds and ms
const roundToFiveMinutes = (date) => {
    // Start and End Time must be within the current time, so ceil value will not work because ceil value will be in the future
    const minutes = Math.floor(date.getMinutes() / 5) * 5;
    date.setMinutes(minutes, 0, 0); // Set minutes and ignore seconds and ms
    return date;
};