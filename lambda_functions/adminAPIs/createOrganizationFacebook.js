const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  /////////////////////////////////////////////////////////////////////////////
  let OrgId = event['OrgId'];
  let PageAccessToken = event['PageAccessToken'];
  let FacebookContactFlowId = event['FacebookContactFlowId'];
  let FacebookPageId = event['FacebookPageId'];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];


  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let conAccountsDB = await rds.createConnectionwithDB('omningage', false);

  let Response;
  let duplicateboolian = false;
  let checkduplicate = `SELECT FacebookPageId FROM Customer_Facebook`;
  let CreateOrganizationfacebook = `INSERT INTO Organization_Facebook (FacebookPageId, FacebookPageAccessToken, ContactFlowId, OrgId) Values(?,?,?,?)`;
  let field = [FacebookPageId, PageAccessToken, FacebookContactFlowId, OrgId];

  let createcustomerfacebook = `INSERT INTO Customer_Facebook (FacebookPageId, OmniCustomerID) Values(?,?)`;
  let fieldforomni = [FacebookPageId, CustomerId];

  try {
    let duplicatecheck = await rds.getRecordFromRDS(conAccountsDB, checkduplicate);
    console.log({ duplicatecheck });
    let numbersArray = Object.values(JSON.parse(JSON.stringify(duplicatecheck)));
    for (const item of numbersArray) {
      if (item.FacebookPageId == FacebookPageId) {
        duplicateboolian = true;
        Response = {
          status: 409,
          body: {
            message: "Facebook FacebookPageId is already Bind with Other Organization"
          }
        };
        break;
      }
    }
    if (!duplicateboolian) {
      let create = await rds.getRecordFromRDS(conDB, CreateOrganizationfacebook, field);
      console.log({ create });
      let updatedetails = await rds.getRecordFromRDS(conAccountsDB, createcustomerfacebook, fieldforomni);
      console.log({ updatedetails });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || FacebookPageId, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Created Organization Facebook" });
      Response = {
        status: 200,
        body: {
          Id: create.insertId,
          OrgId: OrgId,
          FacebookPageId: FacebookPageId,
          PageAccessToken: PageAccessToken,
          FacebookContactFlowId: FacebookContactFlowId,
          message: "Orgnization Facebook has been created Successfully"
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
      Reason: data.Reason || "Created Organization Facebook"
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
