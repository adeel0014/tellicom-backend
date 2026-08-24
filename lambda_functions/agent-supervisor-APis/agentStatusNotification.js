const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

const webSocketClient = new ApiGatewayManagementApiClient({
    endpoint: `https://${process.env.DOMAINNAME}/${process.env.STAGE}`
});

exports.handler = async (event, context, callback) => {
    console.log("Event Params:", event.queryStringParameters);
    const res = rds.response;
    try {
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
            AgentName: Joi.string().required(),
            duration: Joi.string().required(),
            state: Joi.string().required(),
            channel: Joi.string().optional().allow(""),
            contacts: Joi.string().optional().allow(""),
            type: Joi.string().optional().allow(""),
            eventType: Joi.string().optional().allow(""),
            contactId: Joi.string().optional().allow("")
        }).unknown(true);

        const { error, value } = schema.validate({
            ...event.queryStringParameters,
            ...event.headers
        });

        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }

        await publishAgentState(value.userid, event.queryStringParameters);

        res.statusCode = 200;
        res.body = JSON.stringify({ message: "Notification generated" });
        callback(null, res);
    } catch (err) {
        console.log("Error in generate notification", err);
        res.statusCode = 500;
        res.body = JSON.stringify(err);
        callback(null, res);
    }
};

async function publishAgentState(userId, params) {
    const ids = await getConnections(userId, true);
    console.log("Publishing to connections:", ids, "with message:", params);
    const message = { data: params, action: "changeState" };

    if (ids.length > 0) {
        await sendNotifications(webSocketClient, ids, message);
    }
}

const getConnections = async (userId, isEncrypted = false) => {
    if (isEncrypted) userId = rds.decrypt(userId);
    const redisClient = await rds.getCacheConnection();
    const connections = await redisClient.sMembers(userId);
    await redisClient.quit();

    return connections;
};

const sendNotifications = async (client, ids, message) => {
  try {
    let promisesToSettled = [];
    for (const id of ids) {
      promisesToSettled.push(send(client, id, JSON.stringify(message)));
    }
    const settledPromises = await Promise.allSettled(promisesToSettled);

    // ai_generated_code: single branch avoids empty block (Sonar empty-statement rule)
    settledPromises.forEach((settledPromise, index) => {
      if (settledPromise.status !== "fulfilled") {
        console.error(`WebSocket message ${index} failed:`, settledPromise.reason);
      }
    });
  } catch (err) {
    console.error("websocket message failed:", err);
    throw new Error("websocket message failed: ", err.message);
  }
};

const send = async (client, connectionID, message) => {
  try {
    const postParams = {
      Data: Buffer.from(message),
      ConnectionId: connectionID
    };
    const command = new PostToConnectionCommand(postParams);
    return await client.send(command);
  } catch (err) {
    if (err.$metadata?.httpStatusCode === 410) {
      console.warn(`Connection ${connectionID} is gone (HTTP 410). Skipping.`);
      return;
    }
    throw err;
  }
}