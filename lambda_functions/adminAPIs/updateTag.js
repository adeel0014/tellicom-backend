const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  /////////////////////////////////////////////////////////////////////////////

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let Name = event["Name"];
  let Description = event["Description"];
  let UpdatedBy = event["UpdatedBy"];
  let TagId = event["TagId"];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let timezone = await rds.getTimezone(conDB)
  let timeNow = await rds.formatTimezone(timezone, new Date());
  // allows for using callbacks as finish/error-handlers
  let sql = `UPDATE Tag SET Name=?, Description=?, UpdatedBy=?, UpdatedDate= ? WHERE TagId=?`;
  let field = [Name, Description, UpdatedBy, timeNow, TagId];
  let result = await rds.getRecordFromRDS(conDB, sql, field);
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  }
  catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }
  let affectedRows = result.affectedRows;
  if (result && affectedRows > 0) {
    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: UpdatedBy, EventType, Module, SubModule, Reason: Reason || "Updated Tag" });
    let response = {
      status: 200,
      message: "Data has been updated successfully",
      body: timeNow,
    };
    callback(null, response);
  }
  else {
    callback(null, {
      status: 404,
      message: "Id not found",
      body: null,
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
      Reason: data.Reason || "Updated Tag"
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
