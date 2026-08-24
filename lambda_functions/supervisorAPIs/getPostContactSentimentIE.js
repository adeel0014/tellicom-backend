const { S3Client, GetObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const rds = require("rds");

exports.handler = async (event) => {
  console.log("EVENT ", event);
  let conDB;
  let response = rds.response;
  try {
    const contactId = event.pathParameters.contactId;
    let Channel = event.queryStringParameters?.channel === "voice" ? "Voice" : "Chat";
    let recordingId = event.queryStringParameters?.recordingId;
    console.log({ contactId });
    const UserId = event.headers.userid || event.headers.Userid;
    const decryptId = await rds.decrypt(UserId);
    let secretString = JSON.parse(await rds.getSecret(decryptId,"Agent"));
    const s3Bucket = secretString.S3BucketName;
    console.log({s3Bucket});
    const s3Client = await getS3Client(UserId);
    conDB = await rds.createConnectionwithDB(UserId, true);

      // get the sentiment data from s3 if not found in database
      console.log("GETTING SENTIMENT FROM S3");
      const transSentimentRes = await getSentimentFromS3AndSaveInDatabase(conDB, s3Bucket, contactId, Channel, recordingId, s3Client);
      if (transSentimentRes) {
        if (transSentimentRes.type==='connect') {
          response.statusCode = 200;
          response.body = JSON.stringify({
            ContactId: contactId,
            Channel: Channel,
            Transcript: JSON.stringify(transSentimentRes.data)
          });
        } else {
          response.statusCode = 200;
          response.body = JSON.stringify(transSentimentRes.data);
        }

      } else {
        response.statusCode = 204;
        response.body = JSON.stringify({ message: "No Content Found", body: {} });
      }
      if (conDB) {
        await rds.endConnection(conDB);
      }
    return response;
  } catch (error) {
    if (conDB) {
      await rds.endConnection(conDB);
    }
    console.error("Error:", error);
    response.statusCode = 500;
    response.body = JSON.stringify(error);
    return response;
  }
};

// Main orchestrator - retrieves sentiment data from S3 and processes it
async function getSentimentFromS3AndSaveInDatabase(conDB, bucketName, contactId, Channel, recordingId, s3Client) {
  try {
    const recordingLocation = await getRecordingLocation(conDB, recordingId);
    if (!recordingLocation) return false;
    
    const prefixes = buildS3Prefixes(recordingLocation, contactId, Channel);
    const { s3Object, isRedacted } = await findBestS3Object(prefixes, bucketName, s3Client);
    if (!s3Object) return false;
    
    const sentimentData = await retrieveAndParseS3Object(bucketName, s3Object, s3Client);
    return formatSentimentResponse(sentimentData, isRedacted, conDB);
  } catch (error) {
    console.log("error in getSentimentFromS3AndSaveInDatabase", error);
    return false;
  }
}

// Fetch recording location from database
async function getRecordingLocation(conDB, recordingId) {
  const sqlQuery = `SELECT Location from Recordings where RecordingId = ?`;
  const result = await rds.getRecordFromRDS(conDB, sqlQuery, [recordingId]);
  
  if (!result.length) {
    console.log("No Recording found");
    return null;
  }
  
  console.log("Recording ", result[0]);
  return result[0].Location;
}

// Build S3 prefixes for redacted, non-redacted, and default transcripts
function buildS3Prefixes(location, contactId, Channel) {
  const dateParts = extractDateFromLocation(location);
  const { year, month, day } = dateParts;
  
  console.log({ year, month, day, Channel });
  
  return {
    redacted: `Analysis/${Channel}/Redacted/${year}/${month}/${day}/${contactId}`,
    nonRedacted: `Analysis/${Channel}/${year}/${month}/${day}/${contactId}`,
    default: location.split("/").slice(1).join("/")
  };
}

// Extract date components from S3 location path
function extractDateFromLocation(location) {
  const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
  const matches = location.match(regex);
  
  return matches && matches.length > 3
    ? { year: matches[1], month: matches[2], day: matches[3] }
    : { year: null, month: null, day: null };
}

// Find best available S3 object (priority: redacted > non-redacted > default)
async function findBestS3Object(prefixes, bucketName, s3Client) {
  try {
    const [redacted, nonRedacted, defaultObj] = await Promise.all([
      getS3ObjectKey(prefixes.redacted, bucketName, s3Client),
      getS3ObjectKey(prefixes.nonRedacted, bucketName, s3Client),
      getS3ObjectKey(prefixes.default, bucketName, s3Client)
    ]);
    
    if (redacted?.Contents?.length) {
      console.log('Redacted object found');
      return { s3Object: selectJsonObject(redacted), isRedacted: true };
    }
    
    if (nonRedacted?.Contents?.length) {
      console.log('Non-Redacted object found');
      return { s3Object: nonRedacted.Contents.find(obj => obj.Key.endsWith(".json")), isRedacted: true };
    }
    
    if (defaultObj?.Contents?.length) {
      console.log('Analysis object not found, returning default transcript');
      return { s3Object: selectJsonObject(defaultObj), isRedacted: false };
    }
    
    console.log("No matching objects found");
    return { s3Object: null, isRedacted: false };
  } catch (err) {
    console.log("error getting s3 objects ", err);
    return { s3Object: null, isRedacted: false };
  }
}

// Select first JSON object from S3 response
function selectJsonObject(s3Response) {
  console.log("S3 files/contents ", JSON.stringify(s3Response));
  const matchingObject = s3Response.Contents.find(obj => obj.Key.endsWith(".json"));
  console.log({ matchingObject });
  return matchingObject;
}

// Retrieve and parse S3 object content
async function retrieveAndParseS3Object(bucketName, s3Object, s3Client) {
  if (!s3Object) {
    console.log("No matching key found");
    return null;
  }
  
  const params = { Bucket: bucketName, Key: s3Object.Key };
  console.log({ getObjectParams: params });
  
  const command = new GetObjectCommand(params);
  const response = await s3Client.send(command);
  console.log({ getObjectData: response });
  
  const bodyString = await streamToString(response.Body);
  console.log(bodyString);
  
  return JSON.parse(bodyString);
}

// Format response based on data type (connect vs analysis)
async function formatSentimentResponse(sentimentData, isRedacted, conDB) {
  if (!sentimentData) return false;
  
  if (!isRedacted) {
    return { type: 'connect', data: sentimentData.Transcript };
  }
  
  const analysisData = await insertDataToPostContactSentiment(conDB, sentimentData);
  return { type: 'analysis', data: analysisData };
}

// List S3 objects with given prefix
async function getS3ObjectKey(prefix, bucketName, s3Client) {
  const params = { Bucket: bucketName, Prefix: prefix };
  console.log({ s3Params: params });
  const command = new ListObjectsV2Command(params);
  return await s3Client.send(command);
}

async function insertDataToPostContactSentiment(conDB, data) {
  try {
    // Extract relevant data from the provided JSON
    const {
      CustomerMetadata,
      Channel,
      ConversationCharacteristics,
      Transcript,
      LanguageCode
    } = data;

    // Convert Transcript data to a JSON string
    let transcriptJson, modifiedTranscriptArray;
    if (Channel === "CHAT") {
      modifiedTranscriptArray = addSentimentsToTranscriptArray(data);
      transcriptJson = JSON.stringify(modifiedTranscriptArray);
    } else {
      // modify transcript array to change ParticipantId to ParticipantRole
      modifiedTranscriptArray = Transcript.map(obj => {
        return {
          ...obj,
          ["ParticipantRole"]: obj["ParticipantId"],
          ...(delete obj["ParticipantId"] && {})
        };
      });
      transcriptJson = JSON.stringify(modifiedTranscriptArray);
    }

    const {
      TalkSpeed,
      TalkTime,
      NonTalkTime,
      Sentiment,
      TotalConversationDurationMillis,
      Interruptions,
      ResponseTime
    } = ConversationCharacteristics;
    const overallSentiment = Sentiment?.OverallSentiment;
    const ChatResponseTime = ResponseTime?.DetailsByParticipantRole;

    return {
      ContactId: CustomerMetadata?.ContactId,
      Channel,
      NonTalkTime: NonTalkTime?.TotalTimeMillis || null,
      AgentSentiment: Channel === "VOICE" ? overallSentiment?.AGENT : overallSentiment?.DetailsByParticipantRole?.AGENT || null,
      CustomerSentiment: Channel === "VOICE" ? overallSentiment?.CUSTOMER : overallSentiment?.DetailsByParticipantRole?.CUSTOMER || null,
      TotalConversationDuration: TotalConversationDurationMillis || null,
      AgentTalkTime: TalkTime?.DetailsByParticipant?.AGENT?.TotalTimeMillis || null,
      CustomerTalkTime: TalkTime?.DetailsByParticipant?.CUSTOMER?.TotalTimeMillis || null,
      AgentTalkSpeed: TalkSpeed?.DetailsByParticipant?.AGENT?.AverageWordsPerMinute || null,
      CustomerTalkSpeed: TalkSpeed?.DetailsByParticipant?.CUSTOMER?.AverageWordsPerMinute || null,
      InterruptionDuration: Interruptions?.TotalTimeMillis || null,
      LanguageCode: LanguageCode || null,
      AgentAverageResponseTime: ChatResponseTime?.AGENT?.Average?.ValueMillis || null,
      CustomerAverageResponseTime: ChatResponseTime?.CUSTOMER?.Average?.ValueMillis || null,
      AgentMaxResponseTime: ChatResponseTime?.AGENT?.Maximum?.ValueMillis || null,
      CustomerMaxResponseTime: ChatResponseTime?.CUSTOMER?.Maximum?.ValueMillis || null,
      Transcript: transcriptJson,
    }
  } catch (error) {
    console.log("Error in insertDataToPostContactSentiment", error);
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
  return transcriptArray.map(item => {
    const sentimentItem = detailsMap.get(item.Id);
    if (sentimentItem) {
      item.Sentiment = sentimentItem.Sentiment;
      item.ProgressiveScore = sentimentItem.ProgressiveScore || 0; // Default to 0 if not found
    }
    return item;
  });
}

async function getS3Client(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({ stsResponse });

    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      client = new S3Client({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken
        }
      });
    } else {
      console.log("NO CROSS ROLE ACCOUNT FOUND");
      client = new S3Client({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting s3 client!", error);
    throw error;
  }
}

function streamToString(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}