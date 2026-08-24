const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  /////////////////////////////////////////////////////////////////////////////
  let Id = event["Id"];
  let OrgId = event['OrgId'];
  let ImapHostName = event['ImapHostName'] ? event['ImapHostName'] : null;
  let SmtpHostName = event['SmtpHostName'] ? event['SmtpHostName'] : null;
  let ImapPort = event['ImapPort'] ? event['ImapPort'] : null;
  let SmtpPort = event['SmtpPort'] ? event['SmtpPort'] : null;
  let UserName = event['userName'];
  let Password = event['Password'] ? event['Password'] : null;
  let Default = event['Default'];
  let TLS = event['TLS'] ? event['TLS'] : null;
  let Emailcontactflowid = event['contactflowid'];
  let serviceProvider = event['serviceProvider'];
  let tenantId = event['TenantId'] ? event['TenantId'] : null;
  let clientId = event['ClientId'] ? event['ClientId'] : null;
  let clientSecret = event['ClientSecret'] ? event['ClientSecret'] : null;
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let Response;
  let UpdateOrganizationDDI = `UPDATE Organization_Email SET OrgId=?,ImapHostName=?,SmtpHostName=?,ImapPort=?,SmtpPort=?,
  UserName=?,EmailPassword=?,DefaultEmail=?,TLS=?, EmailContactFlowId =?, TenantId = ?, ClientId = ?, ClientSecret = ?, ServiceProvider = ? where Id = ?`;
  let field = [OrgId, ImapHostName, SmtpHostName, ImapPort, SmtpPort, UserName, Password, Default, TLS, Emailcontactflowid, tenantId, clientId, clientSecret, serviceProvider, Id];
  try {
    console.log({UpdateOrganizationDDI});
    
    let updateOrgDDI = await rds.getRecordFromRDS(conDB, UpdateOrganizationDDI, field);
    console.log({ updateOrgDDI });
    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || UserName, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Updated Organization Email" });
    Response = {
      OrgId: OrgId,
      ImapHostName: ImapHostName,
      SmtpHostName: SmtpHostName,
      ImapPort: ImapPort,
      SmtpPort: SmtpPort,
      UserName: UserName,
      Password: Password,
      Default: Default,
      TLS: TLS,
      Emailcontactflowid: Emailcontactflowid,
      ServiceProvider: serviceProvider,
      TenantId: tenantId,
      ClientId: clientId,
      ClientSecret: clientSecret,
      Id: Id,
      message: "Organization Email has been Updated successfully",
    };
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
      Reason: data.Reason || "Updated Organization Email"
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
