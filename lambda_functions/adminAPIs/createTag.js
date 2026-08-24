const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  /////////////////////////////////////////////////////////////////////////////

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)
  let timeNow = await rds.formatTimezone(timezone, new Date());
  let response;
  let Name = event["Name"];
  let Description = event["Description"];
  let CreatedBy = event["CreatedBy"];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];

  let sql1 = `select Name from Tag where Name = ? and IsDeleted = 1`
  let sql = `insert into Tag (Name, Description, CreatedBy, CreatedDate) values (?,?,?, ?)`;
  let field = [Name, Description, CreatedBy, timeNow];

  let result = await rds.getRecordFromRDS(conDB, sql1, [Name]);
  console.log("i am first")
  if (result.length > 0) {
    console.log("I am up up up up up up")
    let sq12 = `Update Tag SET IsDeleted = 0 where Name = ?`
    let result1 = await rds.getRecordFromRDS(conDB, sq12, [Name])
    if (result1.affectedRows > 0) {
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Tag" });
      callback(null, {
        status: 200,
        TagId: result1.insertId,
        message: "Tag has been create successfully"
      })
    }
    try {
      console.log("Ending SECOND Conntion Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
      console.log("THREADiD", conDB.threadId);
    }
  }
  else {
    let result1 = await rds.getRecordFromRDS(conDB, sql, field);
    conDB.end();
    if (result1.affectedRows > 0) {
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Tag" });
      response = {
        status: 200,
        message: "Tag has been created successfully",
        Name: field[0],
        Description: field[1],
        CreatedBy: field[2],
        CreatedDate: field[3],
        TagId: result1.insertId
      };
    }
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
      Reason: data.Reason || "Created Tag"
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
      console.log("Audit log sent to SQS for Create");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
