const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const mysql = require('rds/node_modules/mysql2');
const momentTimezone = require('rds/node_modules/moment-timezone');
const rds = require('rds'); 
const sqs = new SQSClient();
exports.handler = async function(event, context) {
  console.log("event records length", event.Records.length);
  const db_credentials = await rds.getSecret(process.env.secretName);
  let conDB = await rds.createConnectionwithDB(JSON.parse(db_credentials));
  try {
    for (const record of event.Records) {
      const parsedData = decodeKinesisRecord(record);
      if (!shouldSkipProcessing(parsedData)) {
        await processRecord(conDB, parsedData);
      }
    }
    await endConnection(conDB);
  }
  catch (err) {
    console.log("Error in populating call detail:", {error: err, eventRecords: event.Records});
    await closeDatabaseConnection(conDB);
    await sqsImplementation(event);
  }
};

function decodeKinesisRecord(record) {
  const payload = Buffer.from(record.kinesis.data, "base64").toString();
  return JSON.parse(payload);
}

function isRealtimeSegmentEvent(parsedData) {
  return parsedData.EventType == 'STARTED' || parsedData.EventType == 'SEGMENTS' || parsedData.EventType == 'COMPLETED';
}

function isVoiceDisconnectEvent(parsedData) {
  return parsedData.InitiationMethod == 'DISCONNECT' && parsedData.Channel == 'VOICE';
}

function isChatDisconnectEvent(parsedData) {
  return parsedData.Queue == null && parsedData.Channel == 'CHAT' && parsedData.Agent == null;
}

function shouldSkipProcessing(parsedData) {
  if (isRealtimeSegmentEvent(parsedData)) {
    console.log("Ending connection, no action performed as the event we received is real time segment");
    return true;
  }
  if (isVoiceDisconnectEvent(parsedData)) {
    console.log("Ending connection, no action performed as the event we received is disconnect");
    return true;
  }
  if (isChatDisconnectEvent(parsedData)) {
    console.log("Ending connection, no action performed as the event we received is disconnect for chat");
    return true;
  }
  return false;
}

async function processRecord(conDB, parsedData) {
  await processAndInsertRecord(conDB, parsedData);
  if(parsedData.VoiceIdResult){
    await insertVoiceIdResult(conDB, parsedData);
  }
}

async function closeDatabaseConnection(conDB) {
  const connectionCheck = await checkConnection(conDB);
  if (connectionCheck) {
    await endConnection(conDB);
  }
}

async function checkConnection(conDb) {
  try {
    let checkQuery = `Select 1`;
    await getRecordFromRDS(conDb, checkQuery, []);
    return true;
  }
  catch (e) {
    console.log("connection is not established: ", e);
    return false;
  }

}

async function endConnection(con) {
  console.log("Endind db connection...", con.threadId);
  return new Promise((resolve, reject) => {
    con.end((error) => (error ? reject(error) : resolve()));
  });
}
async function executeInsertQuery(conDB, field) {
  const queryToInsertDataInCallDetail = `INSERT INTO Call_Detail ( ContactId,ContactAddress, NextContactId, PreviousContactId, Channel,
    Attributes, InitiationTimestamp, InitiationMethod, InitialContactId, DisconnectTimestamp, 
    LastUpdateTimestamp, CustomerHoldDuration, ConnectedToAgentTimestamp, AgentInteractionDuration, NumberOfHolds, 
    LongestHoldDuration, RoutingProfileName, AgentConnectionAttempts, ConnectedToSystemTimestamp, MediaStream, 
    InstanceARN, QueueName, EnqueueTime, DequeueTime, QueueDuration, QueueId, UserId, Feedback, RecordingId, 
    UserHierarchy, DNIS, ACW, FacebookId, DisconnectReason, ThreadId, OrganizationId, CampaignId, ContactChannel,SubType, ScreenRecordingPath, RoutingProfileId, EmailSubject, EmailMetadata) 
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

  try {
    await insertIntoRDS(conDB, queryToInsertDataInCallDetail, field);
    conDB.commit();

  }
  catch (e) {
    console.log("Error occured while inserted data in call detail table:", e);
    conDB.rollback();
    throw e;

  }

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
  catch (err) {
    console.log("error in formating the timezone", err);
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
    console.log(`Error in getCustomerTimezone() `, err);
    return null;

  }
}
async function getRecordFromRDS(con, query, queryFields) {
  const sql = query;
  let promise = new Promise((resolve, reject) => {
    con.query(sql, queryFields, function(err, result, fields) {
      if (err) {
        console.log("Database connection error:", { error: err, fields });
        con.end(function(err) {
          console.log("Error in end connection", err);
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
    con.query(sql, id, function(err, result) {
      if (err) {
        reject(err);
      }
      resolve(result);
    });
  });
  let result = await promise;
  return result;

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

async function processAndInsertRecord(conDB, record) {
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
async function sqsImplementation(event) {
  const SQSparams = {
    MessageBody: JSON.stringify(event),
    QueueUrl: process.env.sqsURL,
    MessageGroupId: '' + Date.now() + '',
    MessageDeduplicationId: '' + Date.now() + '',
  };
  const command = new SendMessageCommand(SQSparams);
  await sqs.send(command);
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