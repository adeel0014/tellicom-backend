const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const rds = require('rds');
const s3Client = new S3Client();
const sqsClient = new SQSClient();
exports.handler = async (event) => {
  try {
    for (const record of event.Records) {
      const { bucket, key } = await extractS3Details(record);
      if (!key || !bucket || !key.startsWith('Analysis/')) {
        continue;
      }

      // Retrieve the object from S3
      const getObjectParams = {
        Bucket: bucket,
        Key: key,
      };

      const { Body } = await s3Client.send(new GetObjectCommand(getObjectParams));

      const s3Data = await streamToString(Body);
      const postContactData = JSON.parse(s3Data);

      // Dump data to database
      let conDB;
      try {
        const db_creds = await rds.getSecret(process.env.secretName);
        conDB = await rds.createConnectionwithDB(JSON.parse(db_creds));
        const contactId = postContactData?.CustomerMetadata?.ContactId;
        await Promise.all([
          insertDataToPostContactSentiment(conDB, postContactData, contactId),
          insertOrUpdatePostContactAnalytics(conDB, postContactData, contactId)
        ]);
        await Promise.all([
          rds.endConnection(conDB),
          sendMessageToSQS(contactId)
        ]);
      } catch (err) {
        await rds.endConnection(conDB);
        console.log('ERROR while dumping data :', err);
      }
      console.log(`Processing completed for object: ${key}`);
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ message: 'Processing completed successfully' }),
    };
  } catch (error) {
    console.error('Error while processing request:', { error, event });
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Internal Server Error' }),
    };
  }
};

async function extractS3Details(record) {
  const body = typeof record.body === 'string' ? JSON.parse(record.body) : record.body;
  if (!Array.isArray(body.Records)) {
    console.warn("No Records array found:", body);
    return { bucket: null, key: null };
  }

  for (const s3Record of body.Records) {
    if (s3Record?.s3?.bucket?.name && s3Record?.s3?.object?.key) {
      const bucket = s3Record.s3.bucket.name;
      const key = decodeURIComponent(s3Record.s3.object.key);
      console.log(`Bucket: ${bucket}, Key: ${key}`);
      return { bucket, key };
    }
    console.warn("BucketName & Key not found:", s3Record);
  }
  return { bucket: null, key: null };
}
const sendMessageToSQS = async (contactId) => {
  try {
    const params = {
      DelaySeconds: 0,
      MessageBody: JSON.stringify({
        data: contactId
      }),
      QueueUrl: process.env.aggregateSentimentsSqsURL
    }
    const command = new SendMessageCommand(params);
    await sqsClient.send(command);
  } catch (error) {
    console.log("Error while sending message to SQS", { error, contactId });
    throw error;
  }
};

async function insertDataToPostContactSentiment(conDB, data, contactId) {
  try {
    // Extract relevant data from the provided JSON
    const {
      Channel,
      ConversationCharacteristics,
      Transcript,
      LanguageCode,
    } = data;

    // Convert Transcript data to a JSON string
    let transcriptJson, modifiedTranscriptArray;
    if (Channel === 'CHAT') {
      modifiedTranscriptArray = addSentimentsToTranscriptArray(data);
      transcriptJson = JSON.stringify(modifiedTranscriptArray);
    } else {
      // modify transcript array to change ParticipantId to ParticipantRole
      modifiedTranscriptArray = Transcript.map(obj => {
        return {
          ...obj,
          ["ParticipantRole"]: obj["ParticipantId"],
          ...(delete obj["ParticipantId"] && {}),
        };
      });
      transcriptJson = JSON.stringify(modifiedTranscriptArray);
    }

    const { TalkSpeed, TalkTime, NonTalkTime, Sentiment, TotalConversationDurationMillis, Interruptions, ResponseTime } = ConversationCharacteristics;
    const overallSentiment = Sentiment?.OverallSentiment;
    const ChatResponseTime = ResponseTime?.DetailsByParticipantRole;
    let sql, fields;
    const isContactExists = `SELECT COUNT(*) AS count FROM PostContactSentiment WHERE ContactId = ?`;
    const isContactExistsResp = await rds.getRecordFromRDS(conDB, isContactExists, [contactId]);
    if (isContactExistsResp[0].count === 0) {
      sql = `INSERT INTO PostContactSentiment (ContactId, Channel, NonTalkTime, AgentSentiment,
      CustomerSentiment, TotalConversationDuration, AgentTalkTime,CustomerTalkTime, AgentTalkSpeed,
      CustomerTalkSpeed, InterruptionDuration, LanguageCode, Transcript,AgentAverageResponseTime,
      CustomerAverageResponseTime, AgentMaxResponseTime, CustomerMaxResponseTime)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
      fields = [
        contactId,
        Channel,
        NonTalkTime?.TotalTimeMillis,
        Channel === 'VOICE' ? overallSentiment?.AGENT : overallSentiment?.DetailsByParticipantRole?.AGENT,
        Channel === 'VOICE' ? overallSentiment?.CUSTOMER : overallSentiment?.DetailsByParticipantRole?.CUSTOMER,
        TotalConversationDurationMillis,
        TalkTime?.DetailsByParticipant?.AGENT?.TotalTimeMillis,
        TalkTime?.DetailsByParticipant?.CUSTOMER?.TotalTimeMillis,
        TalkSpeed?.DetailsByParticipant?.AGENT?.AverageWordsPerMinute,
        TalkSpeed?.DetailsByParticipant?.CUSTOMER?.AverageWordsPerMinute,
        Interruptions?.TotalTimeMillis,
        LanguageCode,
        transcriptJson,
        ChatResponseTime?.AGENT?.Average?.ValueMillis,
        ChatResponseTime?.CUSTOMER?.Average?.ValueMillis,
        ChatResponseTime?.AGENT?.Maximum?.ValueMillis,
        ChatResponseTime?.CUSTOMER?.Maximum?.ValueMillis,
      ];
    } else {
      sql = `UPDATE PostContactSentiment
      SET 
      Channel = ?, 
      NonTalkTime = ?, 
      AgentSentiment = ?, 
      CustomerSentiment = ?, 
      TotalConversationDuration = ?, 
      AgentTalkTime = ?, 
      CustomerTalkTime = ?, 
      AgentTalkSpeed = ?, 
      CustomerTalkSpeed = ?, 
      InterruptionDuration = ?, 
      LanguageCode = ?, 
      Transcript = ?, 
      AgentAverageResponseTime = ?, 
      CustomerAverageResponseTime = ?, 
      AgentMaxResponseTime = ?, 
      CustomerMaxResponseTime = ?
      WHERE ContactId = ?`;
      fields = [
        Channel,
        NonTalkTime?.TotalTimeMillis,
        Channel === 'VOICE' ? overallSentiment?.AGENT : overallSentiment?.DetailsByParticipantRole?.AGENT,
        Channel === 'VOICE' ? overallSentiment?.CUSTOMER : overallSentiment?.DetailsByParticipantRole?.CUSTOMER,
        TotalConversationDurationMillis,
        TalkTime?.DetailsByParticipant?.AGENT?.TotalTimeMillis,
        TalkTime?.DetailsByParticipant?.CUSTOMER?.TotalTimeMillis,
        TalkSpeed?.DetailsByParticipant?.AGENT?.AverageWordsPerMinute,
        TalkSpeed?.DetailsByParticipant?.CUSTOMER?.AverageWordsPerMinute,
        Interruptions?.TotalTimeMillis,
        LanguageCode,
        transcriptJson,
        ChatResponseTime?.AGENT?.Average?.ValueMillis,
        ChatResponseTime?.CUSTOMER?.Average?.ValueMillis,
        ChatResponseTime?.AGENT?.Maximum?.ValueMillis,
        ChatResponseTime?.CUSTOMER?.Maximum?.ValueMillis,
        contactId
      ];
    }
    return await rds.getRecordFromRDS(conDB, sql, fields);
  } catch (error) {
    console.log("Error while inserting data to PostContactSentiment table:", {error, data, contactId});
    throw error;
  }
}

async function insertOrUpdatePostContactAnalytics(conDB, data, contactId) {
  try {
    const summaryContent = data?.ConversationCharacteristics?.ContactSummary?.PostContactSummary?.Content;
    if (!summaryContent) {
      console.log("No PostContactSummary content found, skipping Post_Contact_Analytics upsert", { contactId });
      return;
    }

    const channel = data?.Channel;
    const sql = `INSERT INTO Post_Contact_Analytics (ContactId, Channel, Summary)
                 VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                   Channel = VALUES(Channel),
                   Summary = VALUES(Summary)`;
    const fields = [contactId, channel, summaryContent];

    await rds.getRecordFromRDS(conDB, sql, fields);
  } catch (error) {
    console.log("Error while inserting/updating Post_Contact_Analytics:", { error, contactId, data });
    throw error;
  }
}

function addSentimentsToTranscriptArray(data) {
  const transcriptArray = data.Transcript;
  const detailsArray = data.ConversationCharacteristics.Sentiment.DetailsByTranscriptItemGroup;

  // Create a map for easy lookup
  const detailsMap = new Map(detailsArray.map(item => [item.TranscriptItems[0].Id, item]));
  console.log({ detailsMap });

  // Modify Transcript array
  const modifiedTranscriptArray = transcriptArray.map(item => {
    const sentimentItem = detailsMap.get(item.Id);
    if (sentimentItem) {
      item.Sentiment = sentimentItem.Sentiment;
      item.ProgressiveScore = sentimentItem.ProgressiveScore || 0; // Default to 0 if not found
    }
    return item;
  });
  return modifiedTranscriptArray;
}


// Convert stream to string
const streamToString = (stream) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    stream.on("error", reject);
  });
