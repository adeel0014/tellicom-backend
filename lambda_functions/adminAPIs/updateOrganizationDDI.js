const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  /////////////////////////////////////////////////////////////////////////////
  let OrgId = event["OrgId"];
  let DDI = event["DDI"];
  let Id = event["Id"];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let Response;
  let CheckDuplication = `Select DDI_Domains from OrgnizationDDIs where DDI_Domains = ?`;
  let UpdateOrganizationDDI = `UPDATE OrgnizationDDIs SET OrgId=?, DDI_Domains=? where Id = ?`;
  let field = [OrgId, DDI, Id];
  try {
    let checkDuplicate = await rds.getRecordFromRDS(conDB, CheckDuplication, [DDI]);
    console.log({ checkDuplicate });
    if (checkDuplicate.length > 0) {
      Response = {
        status: 409,
        body: {
          message: "DDI already Exist"
        }
      };
    }
    else {
      let updateOrgDDI = await rds.getRecordFromRDS(conDB, UpdateOrganizationDDI, field);
      console.log({ updateOrgDDI });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || DDI, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Updated Organization DDI" });
      Response = {
        message: "Organization DDI has been Updated successfully",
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
    callback(null, {
      status: 200,
      body: Response,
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
      Reason: data.Reason || "Updated Organization DDI"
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
