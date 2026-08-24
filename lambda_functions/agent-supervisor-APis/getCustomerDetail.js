const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log('event', event);
  event = event.queryStringParameters;
  let UserId = event.userid;
  let instanceId = event.instanceId;
  let phone_number = event.Phonenumber;
  if (phone_number[0] == ' ') {
    phone_number = phone_number.slice(1);
    phone_number = '+' + phone_number;
  }
  let member_ship_no = event.Membership;
  if (member_ship_no == '0' || member_ship_no == undefined) {
    member_ship_no = null;
  }
  let ContactChannel = event.Channel;
  console.log('Phone Number:', phone_number);
  if (ContactChannel !== undefined && (ContactChannel === 'WHATSAPP' || ContactChannel === 'FACEBOOK')) {
    phone_number = event.Details.Parameters.Phone;
  }
  console.log(phone_number);

  if (UserId) {
    let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    UserId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  }

  let conDB = await rds.createConnectionwithDB('omningage', false);
  let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ? || AWSConnectNo = ?`;
  let result = await rds.getRecordFromRDS(conDB, sql_query, [UserId, instanceId]);

  let customerId = result[0].AWSCustomerID

  let con = await rds.createConnectionwithDB(customerId, false);
  console.log('decrypted connection url', con);
  let Response;
  let sql = "SELECT * FROM Customer_Detail WHERE MembershipNumber= ?|| PrimaryPhone=? || SecondaryPhone=? || Email = ? || FacebookId = ? LIMIT 1";
  try {
    let field = [member_ship_no, phone_number, phone_number, phone_number, phone_number];
    let result = await rds.getRecordFromRDS(con, sql, field);
    console.log('Response', result);
    if (result.length > 0) {
      Response = {
        status: 200,
        FirstName: result[0].FirstName,
        LastName: result[0].LastName,
        Address: result[0].Address,
        PrimaryPhone: result[0].PrimaryPhone,
        MembershipNumber: result[0].MembershipNumber,
        SecondaryPhone: result[0].SecondaryPhone,
        Email: result[0].Email,
        Type: result[0].Type,
        Pin: result[0].PIN
      }
    }
    else {
      Response = {
        FirstName: null,
        LastName: null,
        Address: null,
        PrimaryPhone: null,
        SecondaryPhone: null,
        Email: null,
        Type: null,
        Pin: null
      }
    }
  }
  catch (error) {
    let response = rds.response
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error)
    callback(null, response)
  }
  finally {
    await rds.endConnection(con);
    await rds.endConnection(conDB);
    let response = rds.response;
    response.statusCode = 200;
    response.body = JSON.stringify(Response)
    callback(null, response);
  }
};
