const rds = require("rds");

const PERMISSION_BY_SOURCE = {realtimesummarization: "REALTIME_SUMMARIZATION_ACCESS"};

let conDb;
exports.handler = async (event, context, callback) => {
  let response;
  try {
    const userId = event.headers.userid || event.headers.Userid;
    response = rds.response;

    const source = event.queryStringParameters?.source;
    const permissionName = PERMISSION_BY_SOURCE[source];

    const getData = permissionName
      ? await getRpExcludingPermission(userId, permissionName)
      : await getRpFromDatabase(userId);

    if (getData.length === 0) {
      response.statusCode = 204;
      response.body = JSON.stringify(getData);
      callback(null, response);
    }
    else {
      response.statusCode = 200;
      response.body = JSON.stringify(getData);
      callback(null, response);
    }
  }
  catch (error) {
    console.log({ error });
    if (conDb) {
      console.log("ending connnection in catch");
      await rds.endConnection(conDb);
    }
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    console.log({ response });
    callback(null, response);
  }
};

async function getRpFromDatabase(userId, role) {
  let queryToGetRp = `SELECT RoutingProfileId, Name FROM Routing_Profile WHERE isDeleted = 0`;
  conDb = await rds.createConnectionwithDB(userId, true);
  const routingProfiles = await rds.getRecordFromRDS(conDb, queryToGetRp, [role]);
  await rds.endConnection(conDb);
  console.log({ routingProfiles })
  return routingProfiles;
}

async function getRpExcludingPermission(userId, permissionName) {
  const queryToGetRp = `
    SELECT rp.RoutingProfileId, rp.Name FROM Routing_Profile rp WHERE rp.isDeleted = 0
      AND NOT EXISTS (SELECT 1 FROM Permission_Associations pa WHERE pa.PermissionId = (SELECT Id FROM Permissions WHERE Name = ?)
      AND pa.ObjectType = 'ROUTING_PROFILE' AND pa.ObjectId = rp.RoutingProfileId)`;
  conDb = await rds.createConnectionwithDB(userId, true);
  const routingProfiles = await rds.getRecordFromRDS(conDb, queryToGetRp, [permissionName]);
  await rds.endConnection(conDb);
  console.log({ routingProfiles });
  return routingProfiles;
}
