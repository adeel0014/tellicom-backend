const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const sqsClient = new SQSClient();
const rds = require("rds");

exports.handler = async (event) => {
  let response = rds.response, con;
  const { body, retryCount } = parseEventSource(event);
  try {
    console.log('EVENT RECEIVED ', body);
    
    con = await createDatabaseConnection();
    await processRoutingProfile(con, body);
    
    response.statusCode = 200;
    response.body = {
      message: 'routing profile created',
      RoutingProfileId: body.RoutingProfileId
    };
  } catch (err) {
    console.log('error while creating routing profile in omni database : ', err);
    await handleRetryLogic(event, retryCount, err);
  } finally {
    await closeDatabaseConnection(con);
  }
  return response;
};

function parseEventSource(event) {
  if (event.Records?.length) {
    const body = JSON.parse(event.Records[0].body);
    return { body, retryCount: body.retryCount + 1 };
  }
  return { body: event, retryCount: event.retryCount ?? 1 };
}

async function createDatabaseConnection() {
  const db_creds = await rds.getSecret(process.env.secretName);
  return await rds.createConnectionwithDB(JSON.parse(db_creds));
}

async function processRoutingProfile(con, body) {
  const { Name, DefaultOutboundQueueId, Description, MediaConcurrencies, RoutingProfileId, QueueConfigs } = body;
  const mediaConcurrencySettings = extractMediaConcurrencies(MediaConcurrencies);
  
  await insertRoutingProfile(con, RoutingProfileId, Name, Description, DefaultOutboundQueueId, mediaConcurrencySettings);
  await syncQueueRoutingProfiles(con, QueueConfigs, RoutingProfileId);
}

function extractMediaConcurrencies(mediaConcurrencies) {
  const settings = {
    chatEnabled: 0, voiceEnabled: 0, taskEnabled: 0,
    chatConcurrency: null, voiceConcurrency: null, taskConcurrency: null
  };
  
  for (const media of mediaConcurrencies) {
    if (media.Channel === 'CHAT') {
      settings.chatEnabled = 1;
      settings.chatConcurrency = media.Concurrency;
    } else if (media.Channel === 'VOICE') {
      settings.voiceEnabled = 1;
      settings.voiceConcurrency = 1;
    } else if (media.Channel === 'TASK') {
      settings.taskEnabled = 1;
      settings.taskConcurrency = media.Concurrency;
    }
  }
  return settings;
}

async function insertRoutingProfile(con, routingProfileId, name, description, outboundQueueId, settings) {
  const query = `INSERT IGNORE INTO Routing_Profile (RoutingProfileId, Name, Description, OutboundQueueId,
      VoiceEnabled,VoiceConcurrency,ChatEnabled,ChatConcurrency,TaskEnabled,TaskConcurrency)
  VALUES (?, ?, ?, ?,?, ?, ?, ?, ?, ?)`;
  
  const dataUpdated = await rds.getRecordFromRDS(con, query, [
    routingProfileId, name, description, outboundQueueId,
    settings.voiceEnabled, settings.voiceConcurrency,
    settings.chatEnabled, settings.chatConcurrency,
    settings.taskEnabled, settings.taskConcurrency
  ]);
  console.log({ dataUpdated });
}

async function syncQueueRoutingProfiles(con, queueConfigs, routingProfileId) {
  if (!Array.isArray(queueConfigs)) {
    console.warn("queueConfigs is missing or invalid", queueConfigs);
    return;
  } 
  const query = `INSERT INTO Queue_Routing_Profile (QueueId,RoutingProfileId,Channel,Delay,Priority) VALUES (?,?,?,?,?)`;
  
  for (const config of queueConfigs) {
    const { QueueReference } = config;
    const dataUpdated = await rds.getRecordFromRDS(con, query, [
      QueueReference.QueueId, routingProfileId, QueueReference.Channel, config.Delay, config.Priority
    ]);
    console.log({ dataUpdated });
  }
}

async function handleRetryLogic(event, retryCount, originalError) {
  const maxRetries = 3;
  try {
    const { body } = parseEventSource(event);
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

async function closeDatabaseConnection(con) {
  if (con) {
    await rds.endConnection(con);
    console.log('DB CONNECTION CLOSED');
  }
}

async function sendRecordsToSQS(data, retryCount) {
  try {
    const params = {
      MessageBody: JSON.stringify({ ...data, retryCount }),
      QueueUrl: process.env.QueueUrl,
      DelaySeconds: 120 * retryCount
    };
    const command = new SendMessageCommand(params);
    const result = await sqsClient.send(command);
    console.log(result);
  } catch (error) {
    console.error('Error sending message to SQS:', error);
    throw error;
  }
}

async function sendToDLQ(data) {
  const dlqParams = {
    MessageBody: JSON.stringify(data),
    QueueUrl: process.env.DLQUrl
  };

  try {
    const command = new SendMessageCommand(dlqParams);
    const result = await sqsClient.send(command);
    console.log(result);
  } catch (error) {
    console.error('Error sending message to DLQ:', error);
  }
}
