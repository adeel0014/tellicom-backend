const rds = require("rds");

exports.handler = async function (event, context, callback) {
  context.callbackWaitsForEmptyEventLoop = false;
  let response = rds.response;

  let UserId = event.headers.userid || event.headers.Userid;
  UserId = rds.decrypt(UserId);
  let resp = await getAgentsFromCache(UserId);

  if (!resp) {
    try {
      let data = await getAgentsDataFromDatabase(UserId);
      if (data)
        await saveDataInCache(UserId, data);
      response.statusCode = 200;
      response.body = JSON.stringify(data);
    }
    catch (error) {
      console.log("Error while getting available agents:", { error, UserId });
      response.statusCode = error.statusCode ? error.statusCode : 500;
      response.body = JSON.stringify(error);

    }
    finally {
      callback(null, response);
    }
  }
  else {
    response.statusCode = 200;
    response.body = JSON.stringify(resp);
    callback(null, response);
  }
};

async function getAgentsDataFromDatabase(UserId) {

  try {
    let data;
    const sql = `SELECT Distinct(EDR.UserId), EDR.UserName,QC.ARN AS QuickConnectARN, QC.Name AS QuickConnectName,
    EDR.CurrentStateType, EDR.CurrentContactChannel
    FROM User_Event_Detail_Realtime EDR
    INNER JOIN QuickConnect QC ON QC.AssociationId = EDR.UserId;`;

    const conDB = await rds.createConnectionwithDB(UserId, false);
    data = await rds.getRecordFromRDS(conDB, sql, []);
    await rds.endConnection(conDB);
    return data;
  } catch (error) {
    console.log("Error while getting agents from DB:", { error, UserId });
    return null;
  }

}

async function getAgentsFromCache(userId) {
  let client;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    if (!client) return null;
    let quickConnects = await client.get(userId + '_QuickConnects');
    if (!quickConnects) {
      await client.quit();
      return null;
    }
    quickConnects = JSON.parse(quickConnects);
    const users = Object.keys(quickConnects);
    let promises = [];
    users.forEach(user => {
      promises.push(client.get(user))
    });
    console.log("User Cache Promises:", JSON.stringify(promises));
    let result = await runPromisesWithConcurrency(promises, 250)

    result.forEach((userData) => {
      if (userData) {
        let parsedData = JSON.parse(userData);
        if (quickConnects[parsedData.agentId]) {
          quickConnects[parsedData.agentId].forEach(qc => {
            qc.CurrentStateType = parsedData.stateType;
            qc.CurrentContactChannel = parsedData.currentContactType;
          });
        }
      }
    });

    quickConnects = Object.values(quickConnects).flat();
    await client.quit();
    return quickConnects;

  } catch (error) {
    console.log("Error while getting agents from cache:", { error, userId });
    if (client) {
      await client.quit();
    }
    throw error;
  }
}

async function saveDataInCache(userId, data) {
  try {
    let qcMap = new Map();

    data.forEach(item => {
      const uid = item.UserId;
      if (!qcMap.has(uid)) {
        qcMap.set(uid, []);
      }
      qcMap.get(uid).push(item);
    });
    const qcObject = Object.fromEntries(qcMap);
    const client = await rds.getCacheConnection(process.env.cacheURL);

    await client.set(userId + '_QuickConnects', JSON.stringify(qcObject));
    //auto expire after 8 hours
    await client.expire(userId + '_QuickConnects', (8 * 60 * 60));
    await client.quit();
  }
  catch (error) {
    console.log("Error while saving data in Cache:", { error, cacheURL, userId, data });
  }
}

async function runPromisesWithConcurrency(promises, maxConcurrency) {
  const results = [];
  const chunks = Array.from({ length: Math.ceil(promises.length / maxConcurrency) }, (_, index) =>
    promises.slice(index * maxConcurrency, (index + 1) * maxConcurrency)
  );

  for (const chunk of chunks) {
    const chunkResults = await Promise.all(chunk.map(async promise => await promise));
    results.push(...chunkResults);
  }

  return results;
}