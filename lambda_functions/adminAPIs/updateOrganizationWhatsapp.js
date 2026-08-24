const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  /////////////////////////////////////////////////////////////////////////////
  let OrgId = event['OrgId'];
  let ID = event['Id'];
  let WhatsappApiKey = event['WhatsappApiKey'];
  let WhatsappContactFlowId = event['WhatsappContactFlowId'];
  let WhatsappToNumber = event['WhatsappToNumber'];
  let authToken = event['AuthToken'] ? event['AuthToken'] : null;
  let sid = event['SID'] ? event['SID'] : null;
  let provider = event['Provider'] ? event['Provider'] : null;
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let CreatedBy = event["CreatedBy"];
  
  let UpdateOrganizationwhatsapp;
  let field;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let conAccountsDB = await rds.createConnectionwithDB('omningage', false);

  let Response;
  let duplicateboolian = false;
  let checkduplicate = `SELECT id,WhatsappToNumber FROM Organization_Whatsapp;`;
  let getwhatsappnumber = `SELECT WhatsappToNumber from Organization_Whatsapp Where Id = ?`;
  let fieldforwhatsappnum = [ID];

  
    UpdateOrganizationwhatsapp = `UPDATE Organization_Whatsapp SET WhatsappToNumber = ? ,API_Key =?, AuthToken = ?, SID =?, Provider = ?, ContactFlowId = ? WHERE Id = ?`;
    field = [WhatsappToNumber, WhatsappApiKey, authToken, sid, provider, WhatsappContactFlowId, ID];
  
  let updatewhatsappdetailsinomni = `UPDATE Customer_Whatsapp SET WhatsappToNumber = ?  WHERE WhatsappToNumber = ?`;

  try {
    let duplicatecheck = await rds.getRecordFromRDS(conDB, checkduplicate);
    console.log({ duplicatecheck });
    let numbersArray = Object.values(JSON.parse(JSON.stringify(duplicatecheck)));
    for (const item of numbersArray) {
      console.log('index wise whatsapp to numnber: ', item.WhatsappToNumber);
      console.log('index wise whatsapp to numnber: ', item.id);
      if (item.WhatsappToNumber == WhatsappToNumber && item.id == ID) {
        console.log('Entered in if');
        break;
      }
      else if (item.id != ID && item.WhatsappToNumber == WhatsappToNumber) {
        console.log('Entered in else if');
        console.log('MATCHED');
        duplicateboolian = true;
        Response = {
          status: 409,
          body: {
            message: "WhatsApp number is already Bind with Other Organization"
          }
        };
        break;
      }
    }
    if (!duplicateboolian) {
      console.log('Entered in duplicateboolian is false now move further');
      let whatsappNumber = await rds.getRecordFromRDS(conDB, getwhatsappnumber, fieldforwhatsappnum);
      console.log({ whatsappNumber });
      const resultArray = Object.values(JSON.parse(JSON.stringify(whatsappNumber)));
      let num = resultArray[0].WhatsappToNumber;
      console.log({ num });
      let fieldforomni = [WhatsappToNumber, WhatsappApiKey, WhatsappContactFlowId, num];
      let create = await rds.getRecordFromRDS(conDB, UpdateOrganizationwhatsapp, field);
      console.log({ create });
      let updatedetails = await rds.getRecordFromRDS(conAccountsDB, updatewhatsappdetailsinomni, fieldforomni);
      console.log({ updatedetails });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || WhatsappToNumber, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Updated Organization Whatsapp" });
      Response = {
        status: 200,
        body: {
          Id: create.insertId,
          OrgId: OrgId,
          WhatsappApiKey: WhatsappApiKey,
          WhatsappContactFlowId: WhatsappContactFlowId,
          WhatsappToNumber: WhatsappToNumber,
          authToken: authToken,
          SID: sid,
          Provider: provider,
          message: "Orgnization Whatsapp has been updated Successfully"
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
      Reason: data.Reason || "Updated Organization Whatsapp"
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
