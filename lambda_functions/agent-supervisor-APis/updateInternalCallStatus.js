const rds = require('rds');

exports.handler = async (event, context, callback) => {
  console.log("Checking connected calls for timeout");
  const response = rds.response;
  
  try {
    const connectedCalls = await getConnectedCallsFromRedis();
    const updatedCalls = [];
    
    for (const callData of connectedCalls) {
      if (callData.action === 'callConnected') {
        await updateCallStatusInDatabase(callData);
        updatedCalls.push(callData.peerId);
      }
    }
    
    response.statusCode = 200;
    response.body = JSON.stringify({
      status: 200,
      message: `Updated ${updatedCalls.length} connected calls to unknown status`,
      updatedPeerIds: updatedCalls
    });
    callback(null, response);
  } catch (err) {
    console.error("Error checking connected calls:", err);
    response.statusCode = err.statusCode ? err.statusCode : 500;
    response.body = JSON.stringify(err);
    callback(null, response);
  }
};

const getConnectedCallsFromRedis = async () => {
  let client = null;
  const connectedCalls = [];
  
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    const keys = await client.keys('internalCall:*');
    
    for (const key of keys) {
      const data = await client.get(key);
      if (data) {
        const callData = JSON.parse(data);
        const keyParts = key.split(':');
        if (keyParts.length >= 2) {
          callData.userId = keyParts[1];
          callData.redisKey = key;
        }
        connectedCalls.push(callData);
      }
    }
    
    await client.quit();
    return connectedCalls;
  } catch (error) {
    console.error('Error getting connected calls from Redis:', error);
    if (client) await client.quit();
    return [];
  }
};

const updateCallStatusInDatabase = async (callData) => {
  let conDB = null;
  let client = null;
  
  try {
    conDB = await rds.createConnectionwithDB(callData.userId, true);
    const sql = `INSERT INTO InternalCallLogs (SenderId, SenderName, ReceiverId, ReceiverName, PeerId, CallDuration, Action, agentId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
    const params = [
      callData.senderId, 
      '',
      callData.receiverId, 
      '',
      callData.peerId,
      null,
      'unknown',
      callData.senderId
    ];
    
    await rds.getRecordFromRDS(conDB, sql, params);
    await rds.endConnection(conDB);
    
    if (callData.redisKey) {
      client = await rds.getCacheConnection(process.env.cacheURL);
      await client.del(callData.redisKey);
      await client.quit();
    }
  } catch (error) {
    console.error('Error updating call status in database:', error);
    if (conDB) await rds.endConnection(conDB);
    if (client) await client.quit();
  }
};