const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  console.log("E", event);
  /////////////////////////////////////////////////////////////////////////////
  let OrgId = event['OrgId'];
  let ID = event['Id'];
  let PageAccessToken = event['PageAccessToken'];
  let FacebookContactFlowId = event['FacebookContactFlowId'];
  let FacebookPageId = event['FacebookPageId'];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let conAccountsDB = await rds.createConnectionwithDB('omningage', false);

  let Response;
  let duplicateboolian = false;
  let checkduplicate = `SELECT Id,FacebookPageId FROM Organization_Facebook;`;
  let oldfbuserid = `SELECT FacebookPageId FROM Organization_Facebook WHERE Id = ?`;
  let fieldforfbid = [ID];
  let UpdateOrganizationfacebook = `UPDATE Organization_Facebook SET FacebookPageId = ? , FacebookPageAccessToken = ?, 
  ContactFlowId = ? WHERE Id = ?`;
  let field = [FacebookPageId, PageAccessToken, FacebookContactFlowId, ID];

  let updatefacebookdetailsinomni = `UPDATE Customer_Facebook SET FacebookPageId = ? WHERE FacebookPageId = ?`;
  try {
    let duplicatecheck = await rds.getRecordFromRDS(conDB, checkduplicate);
    console.log({ duplicatecheck });
    let numbersArray = Object.values(JSON.parse(JSON.stringify(duplicatecheck)));
    for (const item of numbersArray) {
      if (item.FacebookPageId == FacebookPageId && item.Id == ID) {
        console.log('Entered in if');
        break;
      }
      else if (item.Id != ID && item.FacebookPageId == FacebookPageId) {
        duplicateboolian = true;
        console.log('Entered in else if');
        Response = {
          status: 409,
          body: {
            message: "Facebook PageId is already Bind with Other Organization"
          }
        };
        break;
      }
    }
    if (!duplicateboolian) {
        console.log('Entered in duplicateboolian is false move further');
      let fbuserid = await rds.getRecordFromRDS(conDB, oldfbuserid, fieldforfbid);
      const resultArray = Object.values(JSON.parse(JSON.stringify(fbuserid)));
      let num = resultArray[0].FacebookPageId;
      let fieldforomni = [FacebookPageId, num];
      let create = await rds.getRecordFromRDS(conDB, UpdateOrganizationfacebook, field);
      console.log({ create });
      let updatedetails = await rds.getRecordFromRDS(conAccountsDB, updatefacebookdetailsinomni, fieldforomni);
      console.log({ updatedetails });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || FacebookPageId, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Updated Organization Facebook" });
      Response = {
        status: 200,
        body: {
          Id: create.insertId,
          OrgId: OrgId,
          FacebookPageId: FacebookPageId,
          PageAccessToken: PageAccessToken,
          FacebookContactFlowId: FacebookContactFlowId,
  
          message: "Orgnization Facebook has been updated Successfully"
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
    await rds.endConnection(conAccountsDB);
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
      Reason: data.Reason || "Updated Organization Facebook"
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
