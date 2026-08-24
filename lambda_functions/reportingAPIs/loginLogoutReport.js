const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {
  console.log("EVENT", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ", source);

  /////////////////////////////////////////////////////////////////////////////
  let startTime = event?.queryStringParameters ? event.queryStringParameters.startTime : null;
  let endTime = event?.queryStringParameters ? event.queryStringParameters.endTime : null;
  let timezone = event?.queryStringParameters ? event.queryStringParameters.timezone : null;
  timezone = timezone ? timezone.split('-')[1]?.split('-')[0]?.trim() : null;
  let username = event?.queryStringParameters ? event.queryStringParameters.username : null;
  let downloadBit = event?.queryStringParameters ? event.queryStringParameters.downloadBit : null;

  let fetchingOffSetAndLimit = setOffSetAndLimit(event, downloadBit);
  console.log({ fetchingOffSetAndLimit });

  let response = rds.response;

  try {

    if (downloadBit && downloadBit === 'true') {
      let body = {
        connectionId: event.queryStringParameters.connectionId,
        dateFormat: event.queryStringParameters.dateFormat,
        UserId: UserId,
        source: source,
        startTime: startTime,
        endTime: endTime,
        timezone,
        username: username,
        fetchingOffSetAndLimit

      };
      const params = {
        FunctionName: process.env.DownloadLoginLogout,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(body))
      };
      const command = new InvokeCommand(params);
      await lambda.send(command);

      response.statusCode = 200;
      response.body = JSON.stringify({ status: 200, message: "Download started" });
      callback(null, response);


    }
    else {
      let showData = await dataManipulation(UserId, source, startTime, endTime, username, fetchingOffSetAndLimit);
      response.statusCode = 200;

      let data = {};
      data.statusCode = 200;
      data.showData = showData.Contacts;
      data.count = showData.count[0] ? showData.count[0]['COUNT(1)'] : 0;
      response.body = JSON.stringify(data);
      console.log({ response });
      callback(null, response);


    }

  }
  catch (error) {
    console.log("ERROR IN CATCH", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};




function setOffSetAndLimit(event, downloadBit) {
  let pOffset;
  let pLimit;
  if (downloadBit && downloadBit === 'true') {
    pLimit = 80000;
    pOffset = 0;
  }
  else {
    pOffset = event?.queryStringParameters ? event.queryStringParameters.pOffset : 0;
    pLimit = event?.queryStringParameters ? event.queryStringParameters.pLimit : 50;
  }
  return { pLimit, pOffset };

}


async function dataManipulation(UserId, source, startTime, endTime, username, fetchingOffSetAndLimit) {

  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);


  let conDB = await rds.createConnectionwithDB('omningage', false);
  let SQL = `SELECT Username, 
                    ''  AS FirstName ,
                    '' AS LastName,
                    login_time AS LoginTime, 
                    StartDateTime AS LogoutTime,
                    TIMESTAMPDIFF(SECOND,login_time,StartDateTime) AS Duration 
              FROM ${CustomerId}_Login_Logout_Event 
              WHERE Logout = 1 
              AND login_time >= ? AND StartDateTime <= ? 
              AND FIND_IN_SET(Username,COALESCE(?,Username))
              LIMIT ? OFFSET ?`;

  console.log({ SQL });
  let result = await rds.getRecordFromRDS(conDB, SQL, [startTime, endTime, username, parseInt(fetchingOffSetAndLimit.pLimit), parseInt(fetchingOffSetAndLimit.pOffset)]);
  console.log("result", result);
  let SQLCount = `SELECT COUNT(1)
                  FROM ${CustomerId}_Login_Logout_Event 
                  WHERE Logout = 1
                  AND login_time >= ? AND StartDateTime <= ? 
                  AND FIND_IN_SET(Username,COALESCE(?,Username))
                  LIMIT ? OFFSET ?`;

  console.log({ SQLCount });
  let resultCount = await rds.getRecordFromRDS(conDB, SQLCount, [startTime, endTime, username, parseInt(fetchingOffSetAndLimit.pLimit), parseInt(fetchingOffSetAndLimit.pOffset)]);
  console.log('count: ', resultCount);
  let count = resultCount;

  await rds.endConnection(conDB);
  console.log("Connection Ended Successfully");

  let Contacts = [];
  if (result.length > 0) {
    for (const item of result) {
      Contacts.push({
        AgentUsername: item.Username,
        Login: item.LoginTime,
        Logout: item.LogoutTime,
        Duration: item.Duration,
      });
    }
  }
  console.log({ Contacts });
  return { Contacts, count };
}
