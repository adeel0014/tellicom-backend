const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)
  let CategoryId = event["CategoryId"];
  let Name = event["Name"];
  let Title = event["Title"];
  let Description = event["Description"];
  let TemplateMessage = event["TemplateMessage"];
  let UpdatedBy = event["UpdatedBy"];
  let Id = event["Id"];
  let Summary = event['Summary'];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let updateDate = await rds.formatTimezone(timezone, new Date())

  let sql = `UPDATE Template_Messages SET CategoryId=?, Name=?, Title=?, Summary=?, Description=?, TemplateMessage=?, UpdatedBy=?, UpdatedDate= ? WHERE Id=?`;
  let field = [CategoryId, Name, Title, Summary, Description, TemplateMessage, UpdatedBy, updateDate, Id];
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
    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: UpdatedBy, EventType, Module, SubModule, Reason: Reason || "Updated Message Template" });

    let response = {
      message: "Data has been updated successfully",
      UpdatedDate: updateDate
    };
    callback(null, {
      status: 200,
      body: response,
    });
  }
  else {
    callback(null, {
      status: 404,
      message: "Id not found",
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
      Reason: data.Reason || "Updated Message Template"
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
