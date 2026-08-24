const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand, GetQueueAttributesCommand } = require("@aws-sdk/client-sqs");
const mysql = require('rds/node_modules/mysql2');
const momentTimezone = require('rds/node_modules/moment-timezone');
const rds = require('rds');
const sqsClient = new SQSClient();

exports.handler = async function (event, context) {
  const db_credentials = await rds.getSecret(process.env.secretName);

  const conDB = await rds.createConnectionwithDB(JSON.parse(db_credentials));
  try {
    const count = await getMessageCount();
    const totalCount = parseInt(count.ApproximateNumberOfMessages) + parseInt(count.ApproximateNumberOfMessagesNotVisible) + parseInt(count.ApproximateNumberOfMessagesDelayed);
    console.log("Total Messages in SQS: " + totalCount);

    for (let i = 0; i < totalCount; i++) {
      await fetchMsg(conDB);
    }
    console.log("Data has been updated successfully!");
  }
  catch (error) {
    console.log("Error while processing:", { error, event });
  }
  finally {
    await endConnection(conDB);
  }
};

async function getMessageCount() {
  const params = getParams();
  const command = new GetQueueAttributesCommand(params);
  const sqsData = await sqsClient.send(command);
  return (sqsData.Attributes);
}

function getParams() {
  return {
    QueueUrl: process.env.sqsURL,
    AttributeNames: [
      "ApproximateNumberOfMessages",
      "ApproximateNumberOfMessagesNotVisible",
      "ApproximateNumberOfMessagesDelayed"
    ]
  };
}

async function fetchMsg(conDB) {
  const sqsMsg = await retrieveMessageFromSQS();
  if (!sqsMsg.Messages) return;
  
  const receipt = sqsMsg.Messages[0].ReceiptHandle;
  const event = JSON.parse(sqsMsg.Messages[0].Body);
  
  try {
    await processEventRecords(conDB, event.Records);
    await deleteMessageFromSQS(receipt);
  } catch (error) {
    console.log("Error occure while inserting data:", { error, event });
    await handleProcessingError(error, receipt);
  }
}

async function retrieveMessageFromSQS() {
  const command = new ReceiveMessageCommand({
    QueueUrl: process.env.sqsURL,
    MaxNumberOfMessages: 1
  });
  return await sqsClient.send(command);
}

async function processEventRecords(conDB, records) {
  for (let index = 0; index < records.length; index++) {
    const parsedData = decodeAndParseRecord(records[index]);
    await processRecordIfValid(conDB, parsedData, index, records.length);
  }
}

function decodeAndParseRecord(record) {
  const payload = Buffer.from(record.kinesis.data, "base64").toString();
  console.log("Decoded payload:", payload);
  return JSON.parse(payload);
}

async function processRecordIfValid(conDB, parsedData, index, totalRecords) {
  if (shouldSkipEvent(parsedData)) {
    console.log("Skipping real-time segment event. No action performed.");
    return;
  }
  
  if (index !== totalRecords - 1) return;
  
  if (shouldSkipDisconnectEvent(parsedData)) return;
  
  await insertRecordData(conDB, parsedData);
}

function shouldSkipEvent(parsedData) {
  const skipEventTypes = ['STARTED', 'SEGMENTS', 'COMPLETED'];
  return skipEventTypes.includes(parsedData.EventType);
}

function shouldSkipDisconnectEvent(parsedData) {
  if (parsedData.InitiationMethod == 'DISCONNECT' && parsedData.Channel == 'VOICE') {
    console.log("Skipping 'DISCONNECT' event for Voice channel.");
    return true;
  }
  
  if (parsedData.Queue == null && parsedData.Channel == 'CHAT' && parsedData.Agent == null) {
    console.log("Skipping 'DISCONNECT' event for Chat channel with no Queue or Agent.");
    return true;
  }
  
  return false;
}

async function insertRecordData(conDB, parsedData) {
  await insertRecordInRDS(conDB, parsedData);
  if (parsedData.VoiceIdResult) {
    await insertVoiceIdResult(conDB, parsedData);
  }
}

async function handleProcessingError(error, receipt) {
  if (error.code === 'ER_DUP_ENTRY') {
    await deleteMessageFromSQS(receipt);
  }
}

async function deleteMessageFromSQS(receipt) {
  const deleteSqsParams = {
    QueueUrl: process.env.sqsURL,
    ReceiptHandle: receipt
  };
  const command = new DeleteMessageCommand(deleteSqsParams);
  await sqsClient.send(command);
}

function extractTimestamps(record, timezone) {
  return {
    initiationTimestamp: record?.InitiationTimestamp ? formatTimezone(timezone, record?.InitiationTimestamp) : null,
    disconnectTimestamp: record?.DisconnectTimestamp ? formatTimezone(timezone, record?.DisconnectTimestamp) : null,
    lastUpdateTimestamp: record?.LastUpdateTimestamp ? formatTimezone(timezone, record?.LastUpdateTimestamp) : null,
    connectedToSystemTimestamp: record?.ConnectedToSystemTimestamp ? formatTimezone(timezone, record?.ConnectedToSystemTimestamp) : null,
    connectedToAgentTimestamp: record?.Agent ? formatTimezone(timezone, record?.Agent?.ConnectedToAgentTimestamp) : null
  };
}

function extractAgentMetrics(record) {
  return {
    customerHoldDuration: record?.Agent?.CustomerHoldDuration ? record?.Agent?.CustomerHoldDuration : null,
    agentInteractionDuration: record?.Agent?.AgentInteractionDuration ? record?.Agent?.AgentInteractionDuration : null,
    numberOfHolds: record?.Agent?.NumberOfHolds ? record?.Agent?.NumberOfHolds : null,
    longestHoldDuration: record?.Agent?.LongestHoldDuration ? record?.Agent?.LongestHoldDuration : null,
    routingProfileName: record?.Agent?.RoutingProfile?.Name ? record?.Agent?.RoutingProfile?.Name : null,
    userId: record?.Agent?.ARN ? record.Agent.ARN.substring(record.Agent.ARN.lastIndexOf("/") + 1) : null,
    acw: record?.Agent?.AfterContactWorkDuration ? record?.Agent?.AfterContactWorkDuration : null,
    routingProfileId: record?.Agent?.RoutingProfile?.ARN ? record.Agent.RoutingProfile.ARN.split('/').pop() : null
  };
}

function extractContactMetadata(record, attributes) {
  const phone = attributes.Phone || null;
  
  return {
    contactId: record.ContactId || null,
    nextContactId: record.NextContactId || null,
    previousContactId: record.PreviousContactId || null,
    contactChannel: record.Channel || null,
    initialContactId: record.InitialContactId || null,
    agentConnectionAttempts: record?.AgentConnectionAttempts || null,
    mediastream: record.Recordings?.[0]?.MediaStreamType || null,
    instanceArn: record.InstanceARN || null,
    feedback: attributes.Feedback || null,
    disconnectReason: record.DisconnectReason || null,
    threadid: getEmailThreadId(attributes),
    organizationId: attributes.orgId || null,
    campaignId: record?.Campaign?.CampaignId || null,
    facebookId: getFacebookId(attributes, phone),
    screenRecordingPath: getScreenRecordingPath(record)
  };
}

function getEmailThreadId(attributes) {
  return attributes.channel === 'EMAIL' ? attributes.threadId || null : null;
}

function getFacebookId(attributes, phone) {
  return attributes?.channel === 'FACEBOOK' ? phone : null;
}

function getScreenRecordingPath(record) {
  return record?.Recordings?.find(r => r.MediaStreamType === 'VIDEO')?.Location || null;
}

function buildFieldArray(params) {
  const { timestamps, agentMetrics, contactMetadata, queueParams, contactAddress, initiationMethod, userHierarchy, dnis, channel, subType, attributes, emailSubject, emailMetadata, recordingId } = params;
  return [
    contactMetadata.contactId,
    contactAddress,
    contactMetadata.nextContactId,
    contactMetadata.previousContactId,
    channel,
    JSON.stringify(attributes),
    timestamps.initiationTimestamp,
    initiationMethod,
    contactMetadata.initialContactId,
    timestamps.disconnectTimestamp,
    timestamps.lastUpdateTimestamp,
    agentMetrics.customerHoldDuration,
    timestamps.connectedToAgentTimestamp,
    agentMetrics.agentInteractionDuration,
    agentMetrics.numberOfHolds,
    agentMetrics.longestHoldDuration,
    agentMetrics.routingProfileName,
    contactMetadata.agentConnectionAttempts,
    timestamps.connectedToSystemTimestamp,
    contactMetadata.mediastream,
    contactMetadata.instanceArn,
    queueParams.queueName,
    queueParams.enqueueTimestamp,
    queueParams.dequeueTimestamp,
    queueParams.queueDuration,
    queueParams.queueId,
    agentMetrics.userId,
    contactMetadata.feedback,
    recordingId,
    userHierarchy,
    dnis,
    agentMetrics.acw,
    contactMetadata.facebookId,
    contactMetadata.disconnectReason,
    contactMetadata.threadid,
    contactMetadata.organizationId,
    contactMetadata.campaignId,
    contactMetadata.contactChannel,
    subType,
    contactMetadata.screenRecordingPath,
    agentMetrics.routingProfileId,
    emailSubject,
    JSON.stringify(emailMetadata),
    contactAddress,
    contactMetadata.nextContactId,
    contactMetadata.previousContactId,
    channel,
    JSON.stringify(attributes),
    timestamps.initiationTimestamp,
    initiationMethod,
    contactMetadata.initialContactId,
    timestamps.disconnectTimestamp,
    timestamps.lastUpdateTimestamp,
    agentMetrics.customerHoldDuration,
    timestamps.connectedToAgentTimestamp,
    agentMetrics.agentInteractionDuration,
    agentMetrics.numberOfHolds,
    agentMetrics.longestHoldDuration,
    agentMetrics.routingProfileName,
    contactMetadata.agentConnectionAttempts,
    timestamps.connectedToSystemTimestamp,
    contactMetadata.mediastream,
    contactMetadata.instanceArn,
    queueParams.queueName,
    queueParams.enqueueTimestamp,
    queueParams.dequeueTimestamp,
    queueParams.queueDuration,
    queueParams.queueId,
    agentMetrics.userId,
    contactMetadata.feedback,
    recordingId,
    userHierarchy,
    dnis,
    agentMetrics.acw,
    contactMetadata.facebookId,
    contactMetadata.disconnectReason,
    contactMetadata.threadid,
    contactMetadata.organizationId,
    contactMetadata.campaignId,
    contactMetadata.contactChannel,
    subType,
    contactMetadata.screenRecordingPath,
    agentMetrics.routingProfileId,
    emailSubject,
    JSON.stringify(emailMetadata)
  ];
}

async function insertRecordInRDS(conDB, record) {
  const timezone = await getCustomerTimezone(conDB);
  const attributes = record.Attributes ?? null;
  
  const timestamps = extractTimestamps(record, timezone);
  const agentMetrics = extractAgentMetrics(record);
  const contactMetadata = extractContactMetadata(record, attributes);
  
  const contactAddress = getContactAddress(record, attributes);
  const initiationMethod = getInitiationMethod(attributes, record);
  const userHierarchy = getHierarchy(record);
  const dnis = getDNIS(record, attributes);
  const queueParams = getQueueParams(record, timezone);
  const {channel, subType} = getChannelAndSubType(record, attributes);
  const {subject: emailSubject, metadata: emailMetadata} = getEmailSubjectAndMetadata(record);
  
  conDB.beginTransaction();
  const recordingId = (record.Recordings && record.Recordings.length > 0) ? await getRecordingId(conDB, contactAddress, record, timezone) : null;

  const field = buildFieldArray({ timestamps, agentMetrics, contactMetadata, queueParams, contactAddress, initiationMethod, userHierarchy, dnis, channel, subType, attributes, emailSubject, emailMetadata, recordingId });
  await executeInsertQuery(conDB, field);
}



async function executeInsertQuery(conDB, field) {
  const queryToInsertDataInCallDetail = `INSERT INTO Call_Detail ( ContactId,ContactAddress, NextContactId, PreviousContactId, Channel,
    Attributes, InitiationTimestamp, InitiationMethod, InitialContactId, DisconnectTimestamp, 
    LastUpdateTimestamp, CustomerHoldDuration, ConnectedToAgentTimestamp, AgentInteractionDuration, NumberOfHolds, 
    LongestHoldDuration, RoutingProfileName, AgentConnectionAttempts, ConnectedToSystemTimestamp, MediaStream, 
    InstanceARN, QueueName, EnqueueTime, DequeueTime, QueueDuration, QueueId, UserId, Feedback, RecordingId, 
    UserHierarchy, DNIS, ACW, FacebookId, DisconnectReason, ThreadId, OrganizationId, CampaignId, ContactChannel, SubType, ScreenRecordingPath, RoutingProfileId, EmailSubject, EmailMetadata) 
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE
    ContactAddress=?,NextContactId=?, PreviousContactId=?, Channel=?,
    Attributes=?, InitiationTimestamp=?, InitiationMethod=?, InitialContactId=?, 
    DisconnectTimestamp=?, LastUpdateTimestamp=?, CustomerHoldDuration=?, 
    ConnectedToAgentTimestamp=?, AgentInteractionDuration=?, NumberOfHolds=?, 
    LongestHoldDuration=?, RoutingProfileName=?, AgentConnectionAttempts=?, 
    ConnectedToSystemTimestamp=?, MediaStream=?, InstanceARN=?, 
    QueueName=?, EnqueueTime=?, DequeueTime=?, QueueDuration=?, QueueId=?, 
    UserId=?, Feedback=?, RecordingId=?, UserHierarchy=?, DNIS=?, 
    ACW=?, FacebookId=?, DisconnectReason=?, ThreadId=?, OrganizationId=?, 
    CampaignId=?, ContactChannel=?, SubType=?, ScreenRecordingPath=?, RoutingProfileId=?, EmailSubject=?, EmailMetadata=?;`;

  await insertIntoRDS(conDB, queryToInsertDataInCallDetail, field);
  conDB.commit();

}

async function endConnection(con) {
  console.log("Ending DB connection:");
  return new Promise((resolve, reject) => {
    con.end((error) => (error ? reject(error) : resolve()));
  });
}

function formatTimezone(timezone, datetime) {
  try {

    if (datetime == null) {
      return null;
    }
    datetime = momentTimezone(datetime).tz(timezone).format();
    let date = datetime.split('T')[0];
    let time = datetime.split('T')[1];
    if (time.includes('+'))
      time = time.split('+')[0];
    else {
      time = time.split('-')[0];
    }
    time = time.replace('Z', '');
    datetime = date + ' ' + time;

    return datetime;


  }
  catch (error) {
    console.log("Error while formating the timezone:", { error, timezone, datetime });
    return null;
  }
}

function getChannelAndSubType(record, attributes) {
  let channel = attributes?.channel ? attributes.channel : record.Channel;
  let subType = record?.SegmentAttributes["connect:Subtype"]?.ValueString ? record.SegmentAttributes["connect:Subtype"].ValueString : null;
  if (channel == 'CHAT' && subType == 'connect:WhatsApp') {
    channel = 'WHATSAPP';
  } else if (channel == 'CHAT') {
    channel = 'WEB';
  }
  return { channel, subType };
}

function getVoiceAddress(record, attributes) {
  if (record.InitiationMethod === "WEBRTC_API") {
    return attributes?.Phone ? attributes.Phone : '';
  }
  return record.CustomerEndpoint?.Address ? record.CustomerEndpoint.Address : '';
}

function getTaskAddress(attributes) {
  if (attributes.channel === "TWITTER") {
    return attributes?.authorUserName ? attributes.authorUserName : '';
  }
  return attributes?.from ? attributes.from : '';
}

function getChatAddress(record, attributes) {
  if (attributes.channel == 'WEB') {
    return attributes?.Phone || attributes.Email || '';
  }
  if (attributes.channel == 'SMS' || record?.SegmentAttributes["connect:Subtype"]?.ValueString === 'connect:WhatsApp') {
    return record?.CustomerEndpoint?.Address ? record.CustomerEndpoint.Address : '';
  }
  return attributes?.Phone ? attributes.Phone : '';
}

function getContactAddress(record, attributes) {
  if (record.Channel === "VOICE") {
    return getVoiceAddress(record, attributes);
  }
  if (record.Channel === "TASK") {
    return getTaskAddress(attributes);
  }
  if (record.Channel === "CHAT") {
    return getChatAddress(record, attributes);
  }
  if (record.Channel === "EMAIL") {
    return record?.CustomerEndpoint?.Address ? record.CustomerEndpoint.Address : '';
  }
  return '';
}

const getEmailSubjectAndMetadata = (record) => {
  let subject = null;
  let metadata = null;
  
  if (record.Channel === "EMAIL") {
    // Extract subject
    subject = record?.SegmentAttributes["connect:EmailSubject"]?.ValueString || null;
    if (subject) {
      // Remove leading "Re:" (case-insensitive, with optional spaces)
      subject = subject.replace(/^Re:\s*/i, '');
    }
    
    // Extract metadata
    const additionalEmailRecipients = record.AdditionalEmailRecipients || { CcList: [], ToList: [] };
    const contactAssociationId = record.ContactAssociationId || null;
    
    // Extract attachments from References
    const attachments = [];
    if (record.References && Array.isArray(record.References)) {
      record.References.forEach(ref => {
        if (ref.Type === "ATTACHMENT" && ref.Value) {
          attachments.push(ref.Value);
        }
      });
    }
    
    metadata = {
      AdditionalEmailRecipients: additionalEmailRecipients,
      ContactAssociationId: contactAssociationId,
      Attachments: attachments
    };
  }
  
  return { subject, metadata };
};

function getDNISForVoiceOrSMS(record) {
  return record.SystemEndpoint?.Address ? record.SystemEndpoint.Address : null;
}

function getDNISForEmail(record, attributes) {
  if (record?.SegmentAttributes["connect:Subtype"]?.ValueString === 'connect:Email') {
    return record?.SystemEndpoint?.Address ? record.SystemEndpoint.Address : null;
  }
  return attributes.to;
}

function getDNISForTask(record, attributes) {
  const agentName = attributes.to || null;
  return record?.Agent?.Username ? record.Agent.Username : agentName;
}

function getDNIS(record, attributes) {
  const channelLower = record.Channel.toLowerCase();
  const attrChannel = attributes.channel;

  if (channelLower === 'voice' || attrChannel === 'SMS') {
    return getDNISForVoiceOrSMS(record);
  }
  if (attrChannel === 'EMAIL' || record.Channel === "EMAIL") {
    return getDNISForEmail(record, attributes);
  }
  if (attrChannel === 'WHATSAPP') {
    return null;
  }
  if (attrChannel === 'FACEBOOK') {
    return attributes.pagetoken ? attributes.pagetoken : null;
  }
  if (attrChannel === 'WEB' || channelLower === 'chat') {
    return attributes.Phone ? attributes.Phone : null;
  }
  if (attrChannel === 'TASK' || channelLower === 'task') {
    return getDNISForTask(record, attributes);
  }
  if (attrChannel === 'MOBILE') {
    return attributes.Phone ? attributes.Phone : null;
  }
  return null;
}

function getHierarchy(record) {
  const hierarchyGroup = record?.Agent?.HierarchyGroups || null;
  if (!hierarchyGroup) {
    return "";
  }

  const levels = ['Level1', 'Level2', 'Level3', 'Level4', 'Level5'];
  const hierarchyParts = [];

  for (const level of levels) {
    const groupName = hierarchyGroup[level]?.GroupName ? hierarchyGroup[level].GroupName : null;
    if (!groupName) {
      break;
    }
    hierarchyParts.push(groupName);
  }

  return hierarchyParts.join('/');
}

function getInitiationMethod(attributes, record) {
  const { Channel, InitiationMethod } = record;
  if (Channel === 'CHAT' || Channel === 'TASK') {
    if (InitiationMethod === 'TRANSFER' || InitiationMethod === 'MONITOR') {
      return InitiationMethod;
    }
    return 'INBOUND';
  } else {
    return attributes?.InitiationMethod ? attributes.InitiationMethod : InitiationMethod;
  }
}

function getQueueParams(record, timezone) {
  let queueName = null,
    enqueueTimestamp = null,
    dequeueTimestamp = null,
    queueId = null,
    queueDuration = null;
  if (record.Queue) {
    queueName = record.Queue.Name;
    enqueueTimestamp = formatTimezone(timezone, record.Queue.EnqueueTimestamp);
    dequeueTimestamp = formatTimezone(timezone, record.Queue.DequeueTimestamp);
    queueDuration = record.Queue.Duration;
    queueId = record.Queue.ARN.substring(record.Queue.ARN.lastIndexOf("/") + 1);

  }
  return { queueName, enqueueTimestamp, dequeueTimestamp, queueDuration, queueId };
}
async function getRecordingId(conDB, contactAddress, record, timezone) {
  const recordingStorageType = record.Recordings ? record.Recordings[0].StorageType : null;
  const recordingStopTime = formatTimezone(timezone, record.Recordings ? record.Recordings[0].StopTimestamp : null);
  const recordingStatus = record.Recordings ? record.Recordings[0].Status : null;
  const startTimestamp = formatTimezone(timezone, record.Recordings ? record.Recordings[0].StartTimestamp : null);
  const participantType = record.Recordings ? record.Recordings[0].ParticipantType : null;
  const mediaStreamType = record.Recordings ? record.Recordings[0].MediaStreamType : null;
  const location = record.Recordings ? record.Recordings[0].Location : null;
  const fragmentStopNumber = record.Recordings ? record.Recordings[0].FragmentStopNumber : null;
  const fragmentStartNumber = record.Recordings ? record.Recordings[0].FragmentStartNumber : null;
  const deletionReason = record.Recordings ? record.Recordings[0].DeletionReason : null;
  const queryToInsertRecording = `INSERT INTO Recordings(ContactAddress,StorageType,StopTimestamp,Status,StartTimestamp,
							   ParticipantType,MediaStreamType,Location,FragmentStopNumber,FragmentStartNumber,DeletionReason)
					VALUES(?,?,?,?,?,?,?,?,?, ?,?);`;
  const field = [
    contactAddress,
    recordingStorageType,
    recordingStopTime,
    recordingStatus,
    startTimestamp,
    participantType,
    mediaStreamType,
    location,
    fragmentStopNumber,
    fragmentStartNumber,
    deletionReason
  ];
  let Response = await insertIntoRDS(conDB, queryToInsertRecording, field);
  return Response["insertId"];

}

async function getCustomerTimezone(conDB) {
  try {
    const sql = `SELECT value FROM Admin_Configurations_V2 WHERE configName = 'Timezone'`;
    let timezoneStr = await getRecordFromRDS(conDB, sql, []);
    timezoneStr = timezoneStr[0]?.value;
    if (timezoneStr) {
      let timezone = timezoneStr.split('-')[1].trim();
      return timezone;
    }
    return null;

  }
  catch (err) {
    console.log("Error while getting Customer Timezone:", err);
    return null;
  }
}
async function getRecordFromRDS(con, query, queryFields) {
  const sql = query;
  console.log("Field given: ", queryFields);
  let promise = new Promise((resolve, reject) => {
    con.query(sql, queryFields, function (err, result, fields) {
      if (err) {
        console.log("Query failed", { err, fields });
        con.end(function (err) {
          console.log(err);
        });
        reject(err);
      }
      else {
        resolve(result);
      }
    });
  });
  let result = await promise;
  return result;
}
async function insertIntoRDS(con, sql, id) {
  let promise = new Promise((resolve, reject) => {
    console.log("Fields:", id);
    con.query(sql, id, function (err, result) {
      if (err) {
        reject(err);
      }
      resolve(result);
    });
  });
  let result = await promise;
  return result;

}


function extractAuthenticationData(authentication) {
  return {
    authMinimumSpeechInSeconds: authentication?.MinimumSpeechInSeconds ? authentication.MinimumSpeechInSeconds : null,
    authResult: authentication?.Result ? authentication.Result : null,
    authScore: authentication?.Score ? authentication.Score : null,
    authScoreThreshold: authentication?.ScoreThreshold ? authentication.ScoreThreshold : null
  };
}

function extractFraudDetectionData(fraudDetection) {
  return {
    fraudGeneratedFraudsterId: fraudDetection?.GeneratedFraudsterId ? fraudDetection.GeneratedFraudsterId : null,
    fraudReasons: fraudDetection?.Reasons?.length ? JSON.stringify(fraudDetection.Reasons) : null,
    fraudResult: fraudDetection?.Result ? fraudDetection.Result : null,
    fraudRiskScoreKnownFraudster: fraudDetection?.RiskScoreKnownFraudster ? fraudDetection.RiskScoreKnownFraudster : null,
    fraudRiskScoreSyntheticSpeech: fraudDetection?.RiskScoreSyntheticSpeech ? fraudDetection.RiskScoreSyntheticSpeech : null,
    fraudRiskScoreVoiceSpoofing: fraudDetection?.RiskScoreVoiceSpoofing ? fraudDetection.RiskScoreVoiceSpoofing : null,
    fraudScoreThreshold: fraudDetection?.ScoreThreshold ? fraudDetection.ScoreThreshold : null,
    fraudWatchlistId: fraudDetection?.WatchlistId ? fraudDetection.WatchlistId : null
  };
}

async function insertVoiceIdResult(conDB, parsedData) {
  const voiceIdResult = parsedData.VoiceIdResult;
  const contactId = parsedData.ContactId ? parsedData.ContactId : null;
  
  const authData = extractAuthenticationData(voiceIdResult.Authentication);
  const fraudData = extractFraudDetectionData(voiceIdResult.FraudDetection);

  const generatedSpeakerId = voiceIdResult.GeneratedSpeakerId ? voiceIdResult.GeneratedSpeakerId : null;
  const speakerEnrolled = voiceIdResult.SpeakerEnrolled ? voiceIdResult.SpeakerEnrolled : null;
  const speakerOptedOut = voiceIdResult.SpeakerOptedOut ? voiceIdResult.SpeakerOptedOut : null;

  const voiceIdResultQuery = `INSERT INTO VoiceID_Result (ContactId, GeneratedSpeakerId, AuthResult, AuthScore, AuthScoreThreshold, AuthMinimumSpeechInSeconds, GeneratedFraudsterId,
  FraudReasons, FraudResult, RiskScoreKnownFraudster, RiskScoreSyntheticSpeech, RiskScoreVoiceSpoofing, ScoreThreshold, WatchlistId, SpeakerEnrolled, SpeakerOptedOut)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  const fields = [
    contactId,
    generatedSpeakerId,
    authData.authResult,
    authData.authScore,
    authData.authScoreThreshold,
    authData.authMinimumSpeechInSeconds,
    fraudData.fraudGeneratedFraudsterId,
    fraudData.fraudReasons,
    fraudData.fraudResult,
    fraudData.fraudRiskScoreKnownFraudster,
    fraudData.fraudRiskScoreSyntheticSpeech,
    fraudData.fraudRiskScoreVoiceSpoofing,
    fraudData.fraudScoreThreshold,
    fraudData.fraudWatchlistId,
    speakerEnrolled,
    speakerOptedOut
  ];
  try {
    await insertIntoRDS(conDB, voiceIdResultQuery, fields);
    console.log("VoiceId Result Data inserted");
  }
  catch (error) {
    console.log("Error occured while inserting VoiceIdResult data in VoiceID_Results table:", error);
    throw error;
  }
}