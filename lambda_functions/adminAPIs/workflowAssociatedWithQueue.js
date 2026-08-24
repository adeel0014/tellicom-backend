const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let workflowId = event.pathParameters.id;
  let queueId = event.pathParameters["queue-id"];
  let body = JSON.parse(event.body);
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)

  let response = rds.response;
  try {

    console.log("step 1");
    let isQueueuExist = await checkQueuesExist(conDB, queueId, response);
    if (!isQueueuExist) {
      // return queue not found
    }
    else if (workflowId) {
      console.log("step 2");
      await checkWorkflowoExist(conDB, workflowId, response);
      console.log("step 3");
      if (await checkAssociationExists(conDB, workflowId, queueId, response)) {
        console.log("step 4");
        response = await updateWorkflowAssociation(conDB, workflowId, queueId, body.CreatedBy, response);
      }
      else {
        console.log("step 5");
        response = await addAssociation(conDB, workflowId, queueId, body.CreatedBy, response, timezone);
      }

      await sendAuditEventToSQS({ userid: UserId, name: body.ConfigName || `Workflow-${workflowId} Queue-${queueId}`, createdBy: body.CreatedBy, EventType: body.EventType, Module: body.Module, SubModule: body.SubModule, Reason: body.Reason || "Associated Workflow with Queue" });
    }
  }
  catch (error) {
    console.log(error);

    response.statusCode = 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });


  }
  finally {
    console.log("RESPONSE", response);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, response);
  }
};




const updateWorkflowAssociation = async (conDB, workflowId, queueId, createdBy, response) => {
  const query = `Update Workflow_Queue Set WorkflowId = ${workflowId} where QueueId = "${queueId}"`;
  try {
    await rds.getRecordFromRDS(conDB, query)
    response.statusCode = 200;
    response.body = JSON.stringify({
      message: "Workflow changed for the queue"
    });
    return response;

  }
  catch (error) {
    console.log(error);
    response.statusCode = 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });
    return response;
  }
}


const addAssociation = async (conDB, workflowId, queueId, createdBy, response, timezone) => {
  const query = `insert into Workflow_Queue (WorkflowId, QueueId, CreatedBy, CreatedDate) values (?,?,?,?)`;
  try {
    let timeNow = await rds.formatTimezone(timezone, new Date());
    await rds.getRecordFromRDS(conDB, query, [workflowId, queueId, createdBy, timeNow]);
    response.statusCode = 200;
    response.body = JSON.stringify({
      message: "Workflow associated"
    });
    return response;
  }
  catch (error) {
    console.log(error);
    response.statusCode = 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });
    return response;
  }

}


const checkAssociationExists = async (conDB, workflowId, queueId, response) => {
  const query = `SELECT * FROM Workflow_Queue where QueueId = "${queueId}"`;
  try {
    let result = await rds.getRecordFromRDS(conDB, query);
    return result.length > 0; 
  }
  catch (error) {
    console.log(error);
    response.statusCode = 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });
    return response;
  }
}


const checkWorkflowoExist = async (conDB, workflowId, response) => {
  const query = `select * from Workflow where id = ${workflowId}`;
  try {
    let result = await rds.getRecordFromRDS(conDB, query);
    if (result.length == 0) {
      let error = new Error("Workflow not found");
      error.status = 404;
      throw error;
    }
    else {
      return true;
    }
  }
  catch (error) {
    console.log(error);
    response.statusCode = 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });
    return response;
  }
}

const checkQueuesExist = async (conDB, queueId, response, callback) => {
  const query = `select * from Queue_Detail where QueueId = "${queueId}"`;
  try {
    let result = await rds.getRecordFromRDS(conDB, query);
    return result.length != 0
  }
  catch (error) {
    console.log(`checkQueuesExist `, error);
    response.statusCode = error.status || 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });
    callback(null, response);
  }
}

const unAssociateWorkflow = async (conDB, queueId, response) => {
  const query = `Delete from Workflow_Queue where QueueId = "${queueId}"`

  try {
    await rds.getRecordFromRDS(conDB, query);
    response.statusCode = 200;
    response.body = JSON.stringify({
      message: "Workflow changed for the queue"
    });
  }
  catch (error) {
    console.log(error);
    response.statusCode = 501;
    response.body = JSON.stringify({
      message: JSON.stringify(error)
    });
    return response;
  }
}

const sendAuditEventToSQS = async (data) => {
  if (data.EventType && data.Module) {
    const auditMessage = {
      UserId: data.userid,
      DateCreated: new Date().toISOString(),
      Name: data.name,
      CreatedBy: data.createdBy,
      EventType: data.EventType,
      Module: data.Module,
      SubModule: data.SubModule,
      Reason: data.Reason || "Associated Workflow with Queue"
    };
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${data.Module}_${data.SubModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS for Associate");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
