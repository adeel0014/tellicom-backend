const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  let conDB, response;
  try {
    console.log("Events:", event);
    const UserId = event.headers.userid || event.headers.Userid;
    const rawBody = event.body || {};
    const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = body;
    conDB = await rds.createConnectionwithDB(UserId, true);
    response = rds.response;
    let Id  = event.pathParameters.id;
    let query = `select * from Workflow where Id = ${Id}`;
    let result = await rds.getRecordFromRDS(conDB, query);
    console.log(result);
    if (result.length == 0) {
      let error = new Error("Invalid workflow id");
      error.status = 400;
      throw error;
    }
    let check = `select * from Workflow_Queue where WorkflowId = ${Id}`;
    
    result = await rds.getRecordFromRDS(conDB,check);
    
    if(result.length == 0){
      query = `delete from Workflow_Condition where WorkflowId = ${Id}`;
      await rds.getRecordFromRDS(conDB, query);
      query = `delete from Workflow where Id = ${Id}`;
      await rds.getRecordFromRDS(conDB, query);

      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Workflow-${Id}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Workflow" });

      response.statusCode = 200;
      response.body = JSON.stringify({
      message: "Workflow deleted successfully"
      });  
    }else{
      let error = new Error("Workflow attached to a queue can not be deleted");
      error.status = 403;
      throw error;
    }
    
    
    console.log("RESPONSE", response);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    
  } catch (error) {
    console.log(error);
    response.statusCode = error.status || 501;
    response.body = JSON.stringify(error);
    console.log("RESPONSE", response);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } finally {
    callback(null, response);
  }
};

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
      Reason: data.Reason || "Deleted Workflow"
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
      console.log("Audit log sent to SQS for Delete");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
