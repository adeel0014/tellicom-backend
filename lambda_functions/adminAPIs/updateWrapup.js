const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let Name = event["Name"];
  let Description = event["Description"];
  let UpdatedBy = event["UpdatedBy"];
  let WrapupId = event["WrapupId"];
  let CategoryId = event["CategoryId"];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];

  let selectAllwrapup = `SELECT Name from  Wrapup_Codes where WrapupId !=? and Name = ? and IsDeleted = 0`;
  let resultSelectAllwrapup = await rds.getRecordFromRDS(conDB, selectAllwrapup, [WrapupId, Name]);
  console.log("resultSelectAllwrapup: ", resultSelectAllwrapup);
  let sql = `UPDATE Wrapup_Codes SET  CategoryId=?, Name=?, Description=?, UpdatedBy=? WHERE WrapupId=?`;
  let field = [CategoryId, Name, Description, UpdatedBy, WrapupId];
  let response = rds.response;
  try {

    if (resultSelectAllwrapup.length == 0) {
      let result = await rds.getRecordFromRDS(conDB, sql, field);
      let affectedRows = result.affectedRows;
      if (result && affectedRows > 0) {
        await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: UpdatedBy, EventType, Module, SubModule, Reason: Reason || "Updated Wrapup" });
        response = {
          status: 200,
          message: "Data has been updated successfully",
          body: null,
        };
      }
      else {
        callback(null, {
          status: 404,
          message: "Id not found",
          body: null,
        });
      }
    }
    else {
      response = {
        status: 409,
        message: "Already exists with this wrapup name",
        body: null
      };
    }
    callback(null, response);

  }
  catch (err) {
    console.log('Error in updating wrapups:', {err, eventBody: event.body});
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
      Reason: data.Reason || "Updated Wrapup"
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
