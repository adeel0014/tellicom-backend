/* eslint-disable no-unsafe-finally */
const rds = require("rds");

exports.handler = async (event) => {
    
    console.log('Eventss:', event);


    let Response;
    const connectionId = event?.requestContext?.connectionId;
    try {
        const client = await rds.getCacheConnection(process.env.cacheURL);

        let connectionInfo = await client.get(connectionId);
        
        console.log('Connection Info fetched ', connectionInfo);
        if (connectionInfo) {
            connectionInfo = JSON.parse(connectionInfo);
            await deleteConnection(client, connectionInfo.userId, connectionId);
            console.log('Update agent object for ', connectionInfo.agentId);
            await updateAgentinfo(client, connectionInfo.agentId);
        }
        await client.quit();
        Response = {
            statusCode: 200,
            message: "WebSocket Disconnected",
            body: JSON.stringify({ message: 'Operation Completed successfully' })
        };

    }
    catch (err) {
        const errorMsg = 'An error occurred while inserting connection data into the Database!';
        console.log("error:", err);
        Response = {
            statusCode: 501,
            message: errorMsg,
            body: JSON.stringify(err)
        };
    }
    return {
        statusCode: Response.statusCode,
        body: JSON.stringify(Response),
    };
};

async function deleteConnection(client, userId, connectionId) {

    await client.sRem(userId, connectionId);
    await client.del(connectionId);

}
async function updateAgentinfo(client, agentId) {
    
    let agentData = await client.get(agentId);

    if (agentData) {
        agentData = JSON.parse(agentData);
        delete agentData.connectionId;
        await client.set(agentId, JSON.stringify(agentData));
        console.log('updated agent data ', agentData);
    }

}