const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  // body is an array of objects with Id and optional audit fields
  const ids = body.map(e => e.Id);
  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = body[0] || {};

  let conDB = await rds.createConnectionwithDB(UserId, true);

  let sql = `DELETE FROM Phone_Book WHERE Phone_Book.Id IN (?)`;
  let sql1 = `DELETE FROM Favourite_Contacts WHERE Favourite_Contacts.Id IN (?)`;
  await rds.getRecordFromRDS(conDB, sql, [ids]);
  await rds.getRecordFromRDS(conDB, sql1, [ids]);

  try {
    console.log("Ending connection now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTION", err);
    console.log("THREADID", conDB.threadId);
  }

  await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Phone Book IDs: ${ids.join(', ')}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Phone Book" });

  callback(null, {
    status: 200,
    message: "Deleted successfully",
    body: null,
  });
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
      Reason: data.Reason || "Deleted Phone Book"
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
