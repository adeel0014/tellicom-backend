const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");

function getKeyByValue(object, value) {
  return Object.keys(object).find((key) => object[key] === value);
}
exports.handler = async(event, context, callback) => {
  console.log("Events:", event);
  let UserId
  UserId = event.headers.userid;

  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  let conDB;
  let queueHistory = [];
  try {
    let con = await rds.createConnectionwithDB('omningage', false);
    let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from UserAccounts.OmniCustomerDetails where AWSCustomerID = ?`;
    console.log({ sql_query });
    let result = await rds.getRecordFromRDS(con, sql_query, [CustomerId]);
    console.log("RESULT FOR CROSS ACCOUNT ROLE", result);
    await rds.endConnection(con);
    let QueueName =
      event["queuename"] == "null" ||
      event["queuename"] == undefined ||
      event["queuename"] == "" ?
      null :
      event["queuename"];

    
    conDB = await rds.createConnectionwithDB(UserId, true);
    let sql = `select QS.QueueId, QS.ContactsQueued, QS.QueuedTime, QS.AvgAbandonTime, QS.ContactsAbandoned, QS.QueueAnswerTime,
  QS.SLA30, QS.SLA60, QS.SLA120, QD.QueueName
  FROM Queue_Stats QS
  left outer join Queue_Detail QD ON QS.QueueId = QD.QueueId
  where QD.QueueName = ?`;

    let data = await rds.getRecordFromRDS(conDB, sql, [QueueName]);
    queueHistory.push({
      QueueName: data[0].QueueName,
      NoOfCallsQueued: data[0].ContactsQueued,
      LongestQueuedTime: data[0].QueuedTime,
      AverageAbandonedTime: data[0].AvgAbandonTime,
      CallsAbanodoned: data[0].ContactsAbandoned,
      AverageAnswerTime: data[0].QueueAnswerTime,
      SLA30: data[0].SLA30,
      SLA60: data[0].SLA60,
      SLA120: data[0].SLA120,
    })
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: err,
      })
    );
  }
  finally {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, {
      status: 200,
      body: queueHistory
    })
  }
};
