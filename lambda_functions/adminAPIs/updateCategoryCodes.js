const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds")

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  const { EventType, Module, SubModule, Reason, ConfigName } = event[0] || {};

  let conDB = await rds.createConnectionwithDB(UserId,true);
  for (const item of event) {
    let CategoryId = item["CategoryId"];
    let Name = item["Name"];
    let Description = item["Description"];
    let UpdatedBy = item["UpdatedBy"];
    let WrapupId = item["WrapupId"];
    // allows for using callbacks as finish/error-handlers

    let sql = `UPDATE Wrapup_Codes SET CategoryId=?, Name=?, Description=?, UpdatedBy=?, UpdatedDate= now() WHERE WrapupId=?`;
    let field = [CategoryId, Name, Description, UpdatedBy, WrapupId];
    await rds.getRecordFromRDS(conDB, sql, field);
  }
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }

  await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Category Codes Update`, createdBy: UserId, EventType, Module, SubModule, Reason: Reason || "Updated Category Codes" });

  let response = {
    status: 200,
    message: "Data has been updated successfully",
    body: null,
  };
  callback(null, response);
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
      Reason: data.Reason || "Updated Category Codes"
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
      console.log("Audit log sent to SQS for Update");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
