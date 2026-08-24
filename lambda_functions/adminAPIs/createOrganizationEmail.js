const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;


  /////////////////////////////////////////////////////////////////////////////
  let OrgId = event['OrgId'];
  let ImapHostName = event['ImapHostName'] ? event['ImapHostName'] : null;
  let SmtpHostName = event['SmtpHostName'] ? event['SmtpHostName'] : null;
  let ImapPort = event['ImapPort'] ? event['ImapPort'] : null;
  let SmtpPort = event['SmtpPort'] ? event['SmtpPort'] : null;
  let UserName = event['userName'];
  let Password = event['Password'] ? event['Password'] : null;
  let Default = event['Default'];
  let TLS = event['TLS'] ? event['TLS'] : null;
  let Emailcontactflowid = event['contactflowid'] ? event['contactflowid'] : null;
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
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let Response;
  let ifexist = `select UserName from Organization_Email where UserName = ?`
  let CreateOrganizationDDI = `INSERT into Organization_Email(OrgId,ImapHostName,SmtpHostName,ImapPort,SmtpPort,UserName,EmailPassword,
  DefaultEmail,TLS,EmailContactFlowId,TenantId,ClientId,ClientSecret,ServiceProvider) 
              Values(?,?,?,?,?,?,?,?,?,?,?,?,?,?);`;
  let field = [OrgId, ImapHostName, SmtpHostName, ImapPort, SmtpPort, UserName, Password, Default, TLS, Emailcontactflowid,
  tenantId,clientId,clientSecret,serviceProvider];
  try {
    let duplicateEntry = await rds.getRecordFromRDS(conDB, ifexist, [UserName])
    console.log({duplicateEntry})
    if (duplicateEntry.length > 0) { 
      Response = {
        status: 409,
        body: {
          message: "UserName already exists"
        }
      }
    }
    else {
      let create = await rds.getRecordFromRDS(conDB, CreateOrganizationDDI, field);
      console.log({ create });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || UserName, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Created Organization Email" });
      Response = {
          status:200,
          body:{
          Id: create.insertId,
          OrgId: OrgId,
          ImapHostName: ImapHostName,
          SmtpHostName: SmtpHostName,
          ImapPort: ImapPort,
          SmtpPort: SmtpPort,
          userName: UserName,
          Password: Password,
          Default: Default,
          TLS: TLS,
          contactflowid: Emailcontactflowid,
          ServiceProvider : serviceProvider,
          TenantId : tenantId,
          ClientId : clientId,
          ClientSecret : clientSecret,
          message: "Orgnization Email has been created Successfully"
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
    callback(null,Response);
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
      Reason: data.Reason || "Created Organization Email"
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
