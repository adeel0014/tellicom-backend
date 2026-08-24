const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const rds = require("rds");
const lambdaClient = new LambdaClient();

const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  /////////////////////////////////////////////////////////////////////////////
  let OrgId = event['OrgId'];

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
  
  let CreateOrganizationwhatsapp;
  let field;

  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let conAccountsDB = await rds.createConnectionwithDB('omningage', false);

  let Response;
  let duplicateboolian = false;
  let checkduplicate = `SELECT WhatsappToNumber FROM Customer_Whatsapp;`;

  CreateOrganizationwhatsapp = `INSERT INTO Organization_Whatsapp (WhatsappToNumber, API_Key, AuthToken, SID, Provider, ContactFlowId, OrgId, CustomerId) Values(?,?,?,?,?,?,?,?);`;
      field = [WhatsappToNumber,WhatsappApiKey, authToken, sid, provider, WhatsappContactFlowId, OrgId, CustomerId];
  console.log("Query :", CreateOrganizationwhatsapp);


  let createcustomerWhatsapp = `INSERT INTO Customer_Whatsapp (WhatsappToNumber, OmniCustomerID) Values(?,?)`;
  let fieldforomni = [WhatsappToNumber, CustomerId];
  console.log({ fieldforomni });

  try {
    let duplicatecheck = await rds.getRecordFromRDS(conAccountsDB, checkduplicate);
    console.log({ duplicatecheck });
    let numbersArray = Object.values(JSON.parse(JSON.stringify(duplicatecheck)));
    for (let i = 0; i < numbersArray.length; i++) {
      console.log('index wise whatsapp to numnber: ', numbersArray[i].WhatsappToNumber);
      if (numbersArray[i].WhatsappToNumber == WhatsappToNumber) {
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
    if (duplicateboolian == false) {
      let create = await rds.getRecordFromRDS(conDB, CreateOrganizationwhatsapp, field);
      console.log({ create });
      let updatedetails = await rds.getRecordFromRDS(conAccountsDB, createcustomerWhatsapp, fieldforomni);
      console.log({ updatedetails });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || WhatsappToNumber, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Created Organization Whatsapp" });
      Response = {
        status: 200,
        body: {
          Id: create.insertId,
          OrgId: OrgId,
          WhatsappToNumber: WhatsappToNumber,
          message: "Orgnization Whatsapp has been created Successfully"
        }
      };
      await whitelistAPIkey(WhatsappApiKey);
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

async function whitelistAPIkey(API_Key) {
  const params = {
    FunctionName: process.env.registerAPIKeyLambda,
    Payload: Buffer.from(JSON.stringify({
      apiKey: API_Key
    })),
  };
  const command = new InvokeCommand(params);
  return await lambdaClient.send(command);
}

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
      Reason: data.Reason || "Created Organization Whatsapp"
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
