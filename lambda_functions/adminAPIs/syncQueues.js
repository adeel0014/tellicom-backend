const { ConnectClient, DescribeQueueCommand, ListQueuesCommand,
      ListHoursOfOperationsCommand,DescribeHoursOfOperationCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");
const moment = require("rds/node_modules/moment");
const stsClient = new STSClient();
const sleep = (waitTimeInMs) => new Promise(resolve => setTimeout(resolve, waitTimeInMs));

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  let connect;
  let result, conDB;

  let con = await rds.createConnectionwithDB('omningage', false);
  let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  console.log({CustomerId});
  let sql = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
  result = await rds.getRecordFromRDS(con, sql, [CustomerId]);
  let Role = result[0].CrossAccountRole;
  let InstanceId = result[0].AWSConnectNo;
  await rds.endConnection(con);
  console.log("region ", result[0].Region, "Role ", Role, "InstanceId ", InstanceId)
  if (result[0].CrossAccountRole) {
    const stsParams = {
      RoleArn: result[0].CrossAccountRole,
      DurationSeconds: 1200,
      RoleSessionName: "cross-account-lambda-session" // any string
    };
    const stsCommand = new AssumeRoleCommand(stsParams);
    const stsResults = await stsClient.send(stsCommand);
    connect = new ConnectClient({
      region: result[0].Region,
      credentials: {
        accessKeyId: stsResults.Credentials.AccessKeyId,
        secretAccessKey: stsResults.Credentials.SecretAccessKey,
        sessionToken: stsResults.Credentials.SessionToken
      }
    });
  }
  else {
    connect = new ConnectClient();
  }
  console.log("Result:::",result[0].AWSCustomerID);
  let DB = result.length > 0 ? result[0].AWSCustomerID : null;

  console.log({DB});
  // Insert Queues
  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    console.log({conDB});
    await fetchHoursOfOperation(conDB, InstanceId, connect);
    let params;
    params = {
      InstanceId: InstanceId,
      MaxResults: 500,
      QueueTypes: [
        "STANDARD",
      ]
    };
    const command = new ListQueuesCommand(params);
    const listQueuesResult = await connect.send(command);
    console.log("list Queues Result res", listQueuesResult);
    await sleep(500);
    for (let i = 0; i < listQueuesResult.QueueSummaryList.length; i++) {
      await sleep(1000);
      console.log("loop triggered ", i)
      let response = await getQueueDetails(connect, InstanceId, listQueuesResult.QueueSummaryList[i].Id);
      console.log("Describe Queues Response In Main ", response);
      if (!response) {
        console.log("error in fetching describe queues ");
        return;
      }
      else {
        console.log("In Else");
        let insertQueues = `INSERT INTO Queue_Detail(QueueId, QueueName, QueueType, QueueChannel,Status,HoursOfOperationId)
            VALUES(?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE
    QueueName = ? , QueueType = ? , QueueChannel = ?, Status = ?, HoursOfOperationId = ? ;`;
        let fields = [listQueuesResult.QueueSummaryList[i].Id, listQueuesResult.QueueSummaryList[i].Name, listQueuesResult.QueueSummaryList[i].QueueType, 'VOICE', response.Status, response.HoursOfOperationId, listQueuesResult.QueueSummaryList[i].Name, listQueuesResult.QueueSummaryList[i].QueueType, 'VOICE', response.Status, response.HoursOfOperationId]

        console.log("Inserting Query ", insertQueues)
        result = await rds.getRecordFromRDS(conDB, insertQueues, fields);
        console.log("result from db ", result);
        let selectQueueName = `SELECT QueueName from Queue_Detail where QueueId = ?`;
        result = await rds.getRecordFromRDS(conDB, selectQueueName, [listQueuesResult.QueueSummaryList[i].Id]);
        if (result[0].QueueName != listQueuesResult.QueueSummaryList[i].Name) {
          let updateQueueName = `UPDATE Queue_Detail SET QueueName = '${listQueuesResult.QueueSummaryList[i].Name}' where QueueId = ? `;
          result = await rds.getRecordFromRDS(conDB, updateQueueName, [listQueuesResult.QueueSummaryList[i].Id]);
        }
      }

    }
  }
  catch (err) {
    JSON.stringify({
      status: 403,
      message: "Failed to sync Queues into Database",
      Id: null,
      body: err,
    })
  }
  finally {
    console.log("Ending Connection Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, {
      status: 200,
      message: "Database has been synced successfully"

    });
  }


};

async function getQueueDetails(connect, instanceId, queueId) {
  console.log("In Function with params ", instanceId, queueId)
  try {

    const params = {
      InstanceId: instanceId,
      /* required */
      QueueId: queueId /* required */
    };
    const command = new DescribeQueueCommand(params);
    const response = await connect.send(command);
    console.log("response of describe queues ", response.Queue);
    return response.Queue;
  }
  catch (ex) {
    console.log("error while fetching describe queues  ", ex);
  }
}

async function fetchHoursOfOperation(conDB, InstanceId, connect) {
  // Insert Hours of operation

  try {
    let deletehop = `Delete from Hours_Of_Operation`;
    await rds.getRecordFromRDS(conDB, deletehop,[]);
    let params = {
      InstanceId: InstanceId,
    };
    const listCommand = new ListHoursOfOperationsCommand(params);
    const listHours = await connect.send(listCommand);
    console.log("listHours", listHours.HoursOfOperationSummaryList);
    await sleep(500);
    let hopIds = listHours.HoursOfOperationSummaryList;
    for (const hop of hopIds) {
      let describeHours = {
        HoursOfOperationId: hop.Id,
        InstanceId: InstanceId
      };
      const command = new DescribeHoursOfOperationCommand(describeHours);
      const describeHOP = await connect.send(command);
      console.log({ describeHOP });
      await sleep(500);
      console.log("CONFIG", describeHOP.HoursOfOperation.Config);
      let hoursConfig = describeHOP.HoursOfOperation.Config;
      for (const config of hoursConfig) {
        console.log("TIME", config.StartTime);
        let startTime = config.StartTime.Hours + ":" + config.StartTime.Minutes;
        let endTime = config.EndTime.Hours + ":" + config.EndTime.Minutes;
        // timezone to utc
        const inputTimezone = describeHOP.HoursOfOperation.TimeZone;
        const combinedDatetimeInInputTimezone = moment.tz(`${moment().format('YYYY-MM-DD')} ${startTime}`, 'YYYY-MM-DD HH:mm', inputTimezone);
        const datetimeInUTC = moment.utc(combinedDatetimeInInputTimezone);
        const startUtcTime = datetimeInUTC.format('HH:mm');
        console.log('UTC Time:', startUtcTime);

        const endcombinedDatetimeInInputTimezone = moment.tz(`${moment().format('YYYY-MM-DD')} ${endTime}`, 'YYYY-MM-DD HH:mm', inputTimezone);
        const enddatetimeInUTC = moment.utc(endcombinedDatetimeInInputTimezone);
        const endtUtcTime = enddatetimeInUTC.format('HH:mm');
        console.log('UTC Time:', endtUtcTime);

        // timezone to utc end 
        let insert = `INSERT INTO Hours_Of_Operation (Id, Name, TimeZone, Description, Day, StartTime, EndTime, UTCStartTime , UTCEndTime) 
        VALUES ('${describeHOP.HoursOfOperation.HoursOfOperationId}', '${describeHOP.HoursOfOperation.Name}', '${describeHOP.HoursOfOperation.TimeZone}',
        '${describeHOP.HoursOfOperation.Description}', '${config.Day}', '${startTime}','${endTime}', '${startUtcTime}' , '${endtUtcTime}')`;
        await rds.getRecordFromRDS(conDB, insert);
      }
    }
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 403,
        message: "Failed to sync hours of operation into Database",
        Id: null,
        body: err,
      })
    );
  }

}
