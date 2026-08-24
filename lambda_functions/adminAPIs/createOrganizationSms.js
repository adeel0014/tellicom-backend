const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("Event :", event);
  const userId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  /////////////////////////////////////////////////////////////////////////////
  let orgId = event['OrgId'];
  console.log(orgId);
  let authToken = event["AuthToken"];
  let sid = event["SID"];
  let fromNumber= event["FromNumber"];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  let conDB = await rds.createConnectionwithDB(userId,true);
  let Response;
  let CheckDuplication = `Select  * FROM Organization_SMS WHERE FromNumber = ?`;
  console.log("Query: ", CheckDuplication);
  let CreateOrganizationSms = `INSERT into  Organization_SMS(AuthToken, SID, OrgId, FromNumber) Values(?,?,?,?)`;
              
  let field = [authToken, sid, orgId, fromNumber];
  console.log({field});
  try {
    let checkDuplicate = await rds.getRecordFromRDS(conDB, CheckDuplication, [fromNumber]);
    console.log({ checkDuplicate });
    if (checkDuplicate.length > 0) {
      Response = {
        status: 409,
        body: {
          message: "Configuration Already Exists"
        }
      };
    }
    else {
      let create = await rds.getRecordFromRDS(conDB, CreateOrganizationSms, field);
      console.log({ create });
      await sendAuditEventToSQS({ userid: userId, name: ConfigName || fromNumber, createdBy: CreatedBy || userId, EventType, Module, SubModule, Reason: Reason || "Created Organization SMS" });
      Response = {
        status: 200,
        body: {
          Id: create.insertId,
          orgId: orgId,
          authToken: authToken,
          sid: sid,
          fromNumber,
          message: "Configuration has been added Successfully"
        }
      };
    }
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
    callback(null, Response);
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
      Reason: data.Reason || "Created Organization SMS"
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
