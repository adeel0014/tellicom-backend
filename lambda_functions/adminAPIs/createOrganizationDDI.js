const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  


  /////////////////////////////////////////////////////////////////////////////
  let DDI = event['DDI'];
  let OrgId = event['OrgId'];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let Response;
  let CheckDuplication = `Select DDI_Domains from OrgnizationDDIs where DDI_Domains = ?`;
  let CreateOrganizationDDI = `INSERT into  OrgnizationDDIs(OrgId,DDI_Domains) 
              Values(?,?);`;
  let field = [OrgId, DDI];
  try {
    let checkDuplicate = await rds.getRecordFromRDS(conDB, CheckDuplication, [DDI])
    console.log({ checkDuplicate })
    if (checkDuplicate.length > 0) {
      Response = {
        status: 409,
        body: {
          message: "DDI already Exist"
        }
      }
    }
    else {
      let create = await rds.getRecordFromRDS(conDB, CreateOrganizationDDI, field);
      console.log({ create });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || DDI, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Created Organization DDI" });
      Response = {
        status: 200,
        body: {
          Id: create.insertId,
          OrgId: OrgId,
          DDI: DDI,
          message: "DDI has been created Successfully"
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
      Reason: data.Reason || "Created Organization DDI"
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
