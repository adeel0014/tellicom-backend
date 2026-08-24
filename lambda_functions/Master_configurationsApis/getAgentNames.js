
const rds = require("rds");
const rds_response = rds.response;

exports.handler = async (event) => {
    try {
        let cachedData = await getDataFromRedis();
        if (cachedData) {
            return response(200, cachedData, rds_response);
        }

        const results = await fetchAgentDataAndUpdateCache();
        return response(200, results, rds_response);

    } catch (error) {
        console.error("Error in getAgentNames lambda:", { error, event });
        const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
            message: "Internal Server Error.",
            statusCode: rds.apiResponseCodes.SERVER_ERROR_500
        };
        return response(statusCode || 500, message, rds_response);
    }
};

async function fetchAgentDataAndUpdateCache() {
    let userAccountsDB;
    try {
        userAccountsDB = await rds.createConnectionwithDB('omningage', false);
        
        const sql = `SELECT DISTINCT CustomerId, AgentName, UserId 
                     FROM UserAccounts.UserFeedback 
                     ORDER BY CustomerId, AgentName`;
        
        const feedbackData = await rds.getRecordFromRDS(userAccountsDB, sql, []);
        
        const groupedData = feedbackData.reduce((acc, record) => {
            const existingCustomer = acc.find(c => c.CustomerId === record.CustomerId);
            
            if (existingCustomer) {
                const agentExists = existingCustomer.Agents.some(a => 
                    a.AgentName === record.AgentName && a.UserId === record.UserId
                );
                if (!agentExists) {
                    existingCustomer.Agents.push({
                        AgentName: record.AgentName,
                        UserId: record.UserId
                    });
                }
            } else {
                acc.push({
                    CustomerId: record.CustomerId,
                    Agents: [{
                        AgentName: record.AgentName,
                        UserId: record.UserId
                    }]
                });
            }
            return acc;
        }, []);

        await setDataToRedis("CustomerAgentsList", JSON.stringify(groupedData));
        return groupedData;

    } catch (error) {
        console.error("Error fetching agent data and updating cache:", error);
        throw error;
    } finally {
        if (userAccountsDB) await rds.endConnection(userAccountsDB);
    }
}

async function getDataFromRedis() {
    let client = null;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);
        const key = "CustomerAgentsList";
        let redisData = await client.get(key);
        await client.quit();

        if (redisData) {
            redisData = JSON.parse(redisData);
        }
        return redisData;
    } catch (err) {
        console.log("Error occurred while getting values from redis:", err);
        if (client) await client.quit();
        return null;
    }
}

async function setDataToRedis(key, data) {
    let client = null;
    try {
        client = await rds.getCacheConnection(process.env.cacheURL);
        await client.set(key, data);
        await client.expire(key, 5 * 60);
        await client.quit();
    } catch (err) {
        console.log("Error occurred while setting values to redis:", err);
        if (client) await client.quit();
    }
}

function response(status, message, response) {
    response.statusCode = status;
    response.body = JSON.stringify(message);
    return response;
}