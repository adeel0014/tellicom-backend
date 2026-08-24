const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Event", JSON.stringify(event));
  const UserId = event.headers.userid || event.headers.Userid;
  const agentId = event["requestContext"]["authorizer"]["agentId"];

  const response = rds.response;
  try {
    const queryForIds = "Call GetSupervisorQueues(?)";
    const sql_query = `SELECT QueueId AS queueId, QueueName AS queueName FROM Queue_Detail`;

    const conDB = await rds.createConnectionwithDB(UserId, true);
    const queueIds = await rds.getRecordFromRDS(conDB, queryForIds, [agentId]);
    let result = await rds.getRecordFromRDS(conDB, sql_query);
    await rds.endConnection(conDB);

    const ids = queueIds[0].map(obj => obj.QueueId);
    console.log('Supervisor queues ', ids);

    if (result?.length > 0) {
      result = result.filter(item => ids.includes(item.queueId));
      response.statusCode = 200;
      response.body = JSON.stringify(result);
    } else {
      response.statusCode = 204;
      response.body = JSON.stringify({ message: 'Queues not found!' });
    }
  } catch (error) {
    console.log("In catch:", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
  } finally {

    callback(null, response);
  }
};