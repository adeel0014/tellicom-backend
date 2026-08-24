const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  let response = rds.response;
  let conDB;
  try {
    const UserId = event.headers.userid || event.headers.Userid;
    if (!UserId) {
      let error = new Error("userid is required");
      error.statusCode = 400;
      throw error;
    }
    conDB = await rds.createConnectionwithDB(UserId, true);
    response = await getQueuesWithAssociatedWorkflow(conDB);
  } catch (error) {
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify({
      message: JSON.stringify(error.message),
    });
  } finally {
    console.log("RESPONSE", response);
    if (conDB) {
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    }
    callback(null, response);
  }
};

const getQueuesWithAssociatedWorkflow = async (conDB) => {
  let response;
  try {
    response = rds.response;
    let query = `SELECT qd.QueueType AS QTyp, qd.QueueId AS QId, qd.QueueName AS Qname, 
    wq.QueueId AS QueueId, w.Id AS WorkflowId, w.Name AS WorkflowName 
    FROM Queue_Detail qd LEFT JOIN Workflow_Queue wq ON qd.QueueId = wq.QueueId
    LEFT JOIN Workflow w ON wq.WorkflowId = w.Id
    WHERE qd.QueueType = 'STANDARD' AND qd.isDeleted = 0;`;
    let queues = await rds.getRecordFromRDS(conDB, query);
    let responseBody = [];
    for (const queue of queues) {
      let obj = {
        QueueId: queue.QId,
        QueueName: queue.Qname,
        WorkflowId: queue.WorkflowId,
        WorkflowName: queue.WorkflowName,
      };
      responseBody.push(obj);
    }
    response.statusCode = 200;
    response.body = JSON.stringify(responseBody);
    return response;
  } catch (error) {
    console.log("Error in getting queues with associated workflow:", error);
    response.statusCode = 500;
    response.body = JSON.stringify({
      message: "Internal server error",
    });
    return response;
  }
};
