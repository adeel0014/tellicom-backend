const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let queueId = event.pathParameters["queue-id"];
  const rawBody = event.body || {};
  const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = body;

  let response = rds.response;
  let conDB;
  try {
         conDB = await rds.createConnectionwithDB(UserId, true);
        console.log("step 1");
        await unAssociateWorkflow(conDB, queueId, response);

        await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Queue-${queueId}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Unassigned Workflow from Queue" });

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
  }
  finally {
    console.log("RESPONSE", response);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, response);
  }
};

const unAssociateWorkflow = async (conDB, queueId, response) => {
  const query = `Delete from Workflow_Queue where QueueId = "${queueId}"`;
  return rds.getRecordFromRDS(conDB, query);  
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
      Reason: data.Reason || "Unassigned Workflow from Queue"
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
      console.log("Audit log sent to SQS for Unassign");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
