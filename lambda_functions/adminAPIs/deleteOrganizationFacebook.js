const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  let body = event.map((e) => {
    return e.Id;
  });

  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = event[0] || {};
  
  let aesDecrypt =  CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  aesDecrypt.toString(CryptoJS.enc.Utf8);
  
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let conAccountsDB = await rds.createConnectionwithDB('omningage', false);
  
  let oldfbuserid = `SELECT FacebookPageId FROM Organization_Facebook WHERE Id = ?`;
  
  let DeleteorgFacebook = `DELETE FROM Organization_Facebook WHERE Id = ?`;
  let DeleteorgWhatsappfromOmni = `DELETE FROM Customer_Facebook WHERE FacebookPageId = ?;`;
  try {
    let fbuserid = await rds.getRecordFromRDS(conDB, oldfbuserid, [body]);
    const resultArray = Object.values(JSON.parse(JSON.stringify(fbuserid)));
    let num = resultArray[0].FacebookPageId;
    console.log({ num });
    let field = [num];
    let deleteorgwhatsapp = await rds.getRecordFromRDS(conDB, DeleteorgFacebook, [body]);
    console.log({ deleteorgwhatsapp });
    let DeleteorgWhatsappFromOmni = await rds.getRecordFromRDS(conAccountsDB, DeleteorgWhatsappfromOmni, field);
    console.log({ DeleteorgWhatsappFromOmni });
    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Facebook IDs: ${body.join(', ')}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Organization Facebook" });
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
    callback(null, {
      status: 200,
      message: "Oragnization Email deleted successfully"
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
      Reason: data.Reason || "Deleted Organization Facebook"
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
      console.log("Audit log sent to SQS for Delete");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
