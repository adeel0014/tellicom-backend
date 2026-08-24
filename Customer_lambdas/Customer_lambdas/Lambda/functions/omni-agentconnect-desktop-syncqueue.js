const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const rds = require("rds");
const sqsClient = new SQSClient();

exports.handler = async (event) => {
  // This lambda will be invoked by syncAWSDataCloudTrail lambda to create a new queue in omni database
  let response = rds.response, con, body, retryCount = 1;
  const maxRetries = 3;
  try {
    // check if event source is sqs or lambda-invoke
    if (event.Records?.length) {
      body = JSON.parse(event.Records[0].body);
      retryCount = body.retryCount + 1; 
    } else {
      body = event;
    }

    console.log('EVENT RECEIVED ',body );
    const { queueID, HoursOfOperationId, Name } = body;

    const query = `INSERT IGNORE INTO Queue_Detail(QueueId,QueueName,QueueType,QueueChannel,Status,HoursOfOperationId)
      VALUES (?,?, 'STANDARD', 'VOICE', 'ENABLED',?)`;

    const db_creds = await rds.getSecret(process.env.secretName);
    con = await rds.createConnectionwithDB(JSON.parse(db_creds));
    const dataUpdated = await rds.getRecordFromRDS(con, query, [queueID,Name,HoursOfOperationId]);
    console.log({ dataUpdated });

    response.staus = 200;
    response.body = {
      message: 'queue created',
      queueID
    };

  } catch (err) {
    console.log('error while creating queue in omni database : ', err);
    
    try {
      if (retryCount <= maxRetries) {
        await sendRecordsToSQS(body, retryCount);
      } else {
        console.error(`Max retries reached (${maxRetries}). Sending message to DLQ.`);
        await sendToDLQ(event);
      }
    } catch (err) {
      console.log('err while sending the event to sqs ', err);
    }
  }
  finally {
    if(con){
      await rds.endConnection(con);
      console.log('DB CONNECTION CLOSED');
    }
  }
  return response;
};

// Function to send each record to SQS with a delay
async function sendRecordsToSQS(data, retryCount) {

  const params = {
    MessageBody: JSON.stringify({ ...data, retryCount }),
    QueueUrl: process.env.QueueUrl,
    DelaySeconds: 120 * retryCount 
  };

  try {
    const command = new SendMessageCommand(params);
    const result = await sqsClient.send(command);
    console.log(result);
  }
  catch (error) {
    console.error('Error sending message to SQS:', error);
    throw error;
  }
}

// Function to send each record to DLQ
async function sendToDLQ(data) {
  const dlqParams = {
    MessageBody: JSON.stringify(data),
    QueueUrl: process.env.DLQUrl
    // Add any other parameters as needed
  };

  try {
    const command = new SendMessageCommand(dlqParams);
    const result = await sqsClient.send(command);
    console.log(result);
  } catch (error) {
    console.error('Error sending message to DLQ:', error);
  }
}
