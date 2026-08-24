const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  /////////////////////////////////////////////////////////////////////////////
  let body = event.map((e) => {
    return e.Id;
  });

  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = event[0] || {};

  let conDB = await rds.createConnectionwithDB(UserId,true);
  let DDIData = `Delete from Organization_Email where Id = ?`
  try {
    let deleteDDIData = await rds.getRecordFromRDS(conDB, DDIData, [body])
    console.log({ deleteDDIData })
    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Email IDs: ${body.join(', ')}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Organization Email" });
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal server error",
        Id: null,
        body: err,
      })
    );
  }
  finally {
      console.log("Ending Connection Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    callback(null, {
      status: 200,
      message: "Oragnization Email deleted successfully"
    });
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
      Reason: data.Reason || "Deleted Organization Email"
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
