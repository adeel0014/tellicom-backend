const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  let result, conDB;

  let con = await rds.createConnectionwithDB("omningage", false);
  let aesDecrypt = CryptoJS.AES.decrypt(UserId, "awslambda-aes-encryption-key");
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);

  let sql = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
  result = await rds.getRecordFromRDS(con, sql, [CustomerId]);
  await rds.endConnection(con);
  console.log("event", event);
  let response = rds.response;

  let DB = result.length > 0 ? result[0].AWSCustomerID : null;
  conDB = await rds.createConnectionwithDB(DB, false);
  try {
    let selectQuery = `select QRP.QueueId, QRP.QueueName, QRP.QueueType, QRP.Status, QD.Name , QD.Day , QD.StartTime,QD.EndTime  FROM Queue_Detail as QRP INNER JOIN Hours_Of_Operation QD ON QRP.HoursOfOperationId = QD.Id
        AND QRP.Status = "ENABLED" `;
    let result = await rds.getRecordFromRDS(conDB, selectQuery);
    console.log("result", result);
    response.statusCode = 200;
    response.body = JSON.stringify(result);
    console.log("response", response);
  } catch (error) {
    console.log({ error });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
  } finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
