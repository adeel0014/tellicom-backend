const rds = require("rds");

exports.handler = async (event) => {
    
    console.log('Eventss:', event);

    const connectionId = event?.requestContext?.connectionId;
    const agentId = event?.queryStringParameters?.agentId;
    const username = event?.queryStringParameters?.username;
    let userId = event?.queryStringParameters?.userid;

    try {
        userId = rds.decrypt(userId);
        
        console.log(`query params dat agentId ${agentId} userId ${userId}`);

        const client = await rds.getCacheConnection(process.env.cacheURL);

        // ai_generated_code: remove prior WebSocket mapping for this agent (same steps as disconnect.js)
        const existingAgentRaw = await client.get(agentId);
        if (existingAgentRaw) {
            const existingAgent = JSON.parse(existingAgentRaw);
            if (existingAgent.connectionId) {
                await deleteConnection(client, existingAgent.userId, existingAgent.connectionId);
                await updateAgentinfo(client, agentId);
            }
        }

        const agentData = await setAgentData(client, agentId, connectionId, userId, username);
        await client
            .multi()
            .sAdd(userId, connectionId)
            .set(agentId, JSON.stringify(agentData))
            .set(connectionId, JSON.stringify({ agentId: agentId, userId: userId }))
            .exec();

            
            console.log('connection data saved in cache ', JSON.stringify(agentData));
        await client.quit();

        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Connection data stored successfully" }),
        };
    }
    catch (err) {
        
        
        console.log("error:", err);
        return {
            statusCode: 501,
            message: 'Unable to handle connection request',
            body: JSON.stringify(err)
        };
    }
};

async function setAgentData(client, agentId, connectionId, userId, username) {
    let agentData = await client.get(agentId);
    if (agentData) {
        agentData = JSON.parse(agentData);
        agentData.connectionId = connectionId;
        agentData.userId = userId;
    }
    else {
        agentData = {
            username: username,
            connectionId: connectionId,
            userId: userId
        };
    }
    return agentData;
}

// ai_generated_code: mirrors disconnect.js deleteConnection — sRem user set, del connection key
async function deleteConnection(client, userId, connectionId) {
    await client.sRem(userId, connectionId);
    await client.del(connectionId);
}

// ai_generated_code: mirrors disconnect.js updateAgentinfo — strip connectionId from agent hash
async function updateAgentinfo(client, agentId) {
    let agentData = await client.get(agentId);
    if (agentData) {
        agentData = JSON.parse(agentData);
        delete agentData.connectionId;
        await client.set(agentId, JSON.stringify(agentData));
        console.log('updated agent data ', agentData);
    }
}