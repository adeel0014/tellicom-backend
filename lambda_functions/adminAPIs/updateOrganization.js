const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds")

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  

  /////////////////////////////////////////////////////////////////////////////
  let Name = event["Name"];
  let Description = event["Description"];
  let BillingAddress = event["BillingAddress"];
  let EmailAddress = event["EmailAddress"];
  let Id = event["Id"];
  let EnableOutboundEmail = event["EnableOutboundEmail"] ? event["EnableOutboundEmail"] : 0;
  let OutboundEmailId = event["OutboundEmailId"] ? event["OutboundEmailId"] : null; 
  let AzureAppId = event["AzureAppId"] ? event["AzureAppId"] : null;
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let Response;
  try {
    let UpdateOrganization = `UPDATE Organization SET Name=? , Description=?, BillingAddress=?, EmailAddress=?, CreatedBy=?, EnableOutboundEmail=?, AzureAppId=? where Id = ?`;
    let field = [Name, Description, BillingAddress, EmailAddress, CreatedBy, EnableOutboundEmail, AzureAppId, Id];
    let updateOrg = await rds.getRecordFromRDS(conDB, UpdateOrganization, field);
    console.log({ updateOrg });
    Response = {
      message: "Organization has been Updated successfully",
    };
      let updatedefaultemail = `UPDATE Organization_Email SET DefaultEmail = CASE WHEN Id= ? THEN 1 ELSE 0 END WHERE OrgId = ?`;
      let updateEmailDefaultValue = await rds.getRecordFromRDS(conDB, updatedefaultemail, [OutboundEmailId, Id]);
      if(updateEmailDefaultValue . affectedRows > 0){
        console.log("UPDATE DONE")
      }
    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Updated Organization" });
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
      Reason: data.Reason || "Updated Organization"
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
