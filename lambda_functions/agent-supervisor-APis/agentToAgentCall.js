const rds = require('rds');
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  console.log("Event body", event.body);
  const response = rds.response;
  try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      actions: Joi.string().required(),
      senderId: Joi.string().required(),
      receiverId: Joi.string().required(),
      senderName: Joi.string().required(),
      receiverName: Joi.string().required(),
      peerId: Joi.string().required(),
      timezone: Joi.string().required(),
      disconnectReason: Joi.string().optional().allow(""),
      callDuration: Joi.number().optional()
    }).unknown(true);
    
    const { error, value } = schema.validate({ ...body, ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    
    value.timestamp = await rds.formatTimezone(value.timezone, Date.now());
    
    await Promise.all([
      publishMessageToAppSync(value.receiverId, value),
      publishMessageToAppSync(value.senderId, value),
      handleEventStorage(value)
    ]);
    
    const messages = {
      'callInitiated': "Call has been initiated",
      'callRinging': "Call is ringing", 
      'callConnected': "Call has been connected",
      'callDisconnected': "Call has been disconnected",
      'callMissed': "Call has been missed",
      'callRejected': "Call has been rejected"
    };
    
    response.statusCode = 200;
    response.body = JSON.stringify({ 
      status: 200, 
      message: messages[value.actions] || "Call action processed" 
    });
    callback(null, response);
  } catch (err) {
    console.log("Error in connecting call", err);
    response.statusCode = err.statusCode ? err.statusCode : 500;
    response.body = JSON.stringify(err);
    callback(null, response);
  }
};

const handleEventStorage = async (data) => {
  const redisEvents = ['callInitiated', 'callRinging', 'callConnected'];
  const dbEvents = ['callDisconnected', 'callMissed', 'callRejected'];
  
  if (redisEvents.includes(data.actions)) {
    await storeEventInRedis(data);
  } else if (dbEvents.includes(data.actions)) {
    await storeEventInDatabase(data);
  }
};

const storeEventInRedis = async (data) => {
  let client = null;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    const redisKey = `internalCall:${data.userid}:${data.peerId}`;
    
    await client.set(
      redisKey,
      JSON.stringify({
        senderId: data.senderId,
        receiverId: data.receiverId,
        peerId: data.peerId,
        action: data.actions,
        timestamp: data.timestamp,
      }),
      "EX",
      5400
    );
    await client.quit();
  } catch (error) {
    console.error('Error storing event in Redis:', error);
    if (client) await client.quit();
  }
};

const storeEventInDatabase = async (data) => {
  let conDB = null;
  try {
    conDB = await rds.createConnectionwithDB(data.userid, true);
    
    const checkSql = `SELECT COUNT(*) as count FROM InternalCallLogs WHERE PeerId = ?`;
    const existing = await rds.getRecordFromRDS(conDB, checkSql, [data.peerId]);
    
    if (existing[0].count > 0) {
      console.log('Call log already exists for peerId:', data.peerId, '- Updating existing record');
      const updateSql = `UPDATE InternalCallLogs SET CallDuration = ?, Action = ? WHERE PeerId = ?`;
      const updateParams = [data.callDuration, data.actions, data.peerId];
      await rds.getRecordFromRDS(conDB, updateSql, updateParams);
      await rds.endConnection(conDB);
      return;
    }
    
    const sql = `INSERT INTO InternalCallLogs (SenderId, SenderName, ReceiverId, ReceiverName, PeerId, CallDuration, Action, agentId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
    const params = [data.senderId, data.senderName, data.receiverId, data.receiverName, data.peerId, data.callDuration, data.actions, data.senderId];
    
    await rds.getRecordFromRDS(conDB, sql, params);
    await rds.endConnection(conDB);
  } catch (error) {
    console.error('Error storing event in database:', error);
    if (conDB) await rds.endConnection(conDB);
  }
};

const publishMessageToAppSync = async (agentId, metadata) => {
  try {
    if (!agentId || !metadata) {
      console.warn('Missing required parameters for AppSync notification:', { agentId, metadata });
      return;
    }

    const appSyncUrl = process.env.appSyncUrl;
    const region = process.env.region;

    if (!appSyncUrl || !region) {
      console.warn('AppSync URL or region not configured, skipping AppSync notification');
      return;
    }

    const mutationData = {
      mutation: 'internalCall',
      variables: {
        input: {
          action: metadata.actions,
          senderId: metadata.senderId,
          receiverId: metadata.receiverId,
          senderName: metadata.senderName,
          receiverName: metadata.receiverName,
          peerId: metadata.peerId,
          disconnectReason: metadata.disconnectReason || null,
          agentId: agentId,
          timestamp: metadata.timestamp
        }
      }
    };
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('Message published to AppSync successfully');
  } catch (error) {
    console.error('Error publishing message to AppSync:', error);
    throw error;
  }
};