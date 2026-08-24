const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let response;
  let Name = event["Name"];
  let Description = event["Description"];
  let CreatedBy = event["CreatedBy"];
  let CategoryId = event['CategoryId'];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];

  let selectAllwrapup = `SELECT Name from  Wrapup_Codes where Name = ? and IsDeleted = 0`;
  let resultSelectAllwrapup = await rds.getRecordFromRDS(conDB, selectAllwrapup, [Name]);

  console.log("resultSelectAllwrapup", resultSelectAllwrapup);

  let sql1 = `select Name from Wrapup_Codes where Name = ? and IsDeleted = 1`
  let sql = `insert into Wrapup_Codes (CategoryId, Name, Description, CreatedBy) values (?,?,?,?)`;
  let field = [CategoryId, Name, Description, CreatedBy];

  try {
    if (resultSelectAllwrapup.length == 0) {
      let result = await rds.getRecordFromRDS(conDB, sql1, [Name]);
      if (result.length > 0) {
        let sq12 = `Update Wrapup_Codes SET IsDeleted = 0, CategoryId=? where Name = ?`
        let result1 = await rds.getRecordFromRDS(conDB, sq12, [CategoryId, Name])
        if (result1.affectedRows > 0) {
          await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Wrapup" });
          response = {
            status: 200,
            WrapupId: result1.insertId,
            message: "Wrapup has been create successfully"
          }
        }
      }
      else {
        let result1 = await rds.getRecordFromRDS(conDB, sql, field);
        if (result1.affectedRows > 0) {
          await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Wrapup" });
          response = {
            status: 200,
            message: "Wrapup has been created successfully",
            CategoryId: field[0],
            Name: field[1],
            Description: field[2],
            CreatedBy: field[3],
            WrapupId: result1.insertId
          };
        }
      }
    }
    else {
      response = {
        status: 409,
        message: "Already exists."
      };
    }
    callback(null, response);
  }
  catch (err) {
    console.log('Error in creating wrapups:', { err, eventBody: event.body });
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
    await rds.endConnection(conDB);
    callback(null, {
      body: response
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
      Reason: data.Reason || "Created Wrapup"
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
