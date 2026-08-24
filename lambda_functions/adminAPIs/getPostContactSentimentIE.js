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
    const secretString = JSON.parse(await rds.getSecret(decryptId, "Agent"));
    const s3Bucket = secretString.S3BucketName;
    console.log({ s3Bucket });
    const s3Client = await getS3Client(UserId);
    conDB = await rds.createConnectionwithDB(UserId, true);



    // get the sentiment data from s3 if not found in database
    console.log("GETTING SENTIMENT FROM S3");
    const transSentimentRes = await getSentimentFromS3AndSaveInDatabase(conDB, s3Bucket, contactId, Channel, recordingId, s3Client);
    if (transSentimentRes) {
      if (transSentimentRes.type === 'connect') {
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

function extractDateFromLocation(location) {
  const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
  const matches = location.match(regex);
  if (matches && matches.length > 3) {
    return { year: matches[1], month: matches[2], day: matches[3] };
  }
  return { year: null, month: null, day: null };
}

function buildS3Prefixes(location, Channel, year, month, day, contactId) {
  const defaultTranscriptPrefix = location.split("/").slice(1).join("/");
  const redactedTranscriptPrefix = `Analysis/${Channel}/Redacted/${year}/${month}/${day}/${contactId}`;
  const nonRedactedTranscriptPrefix = `Analysis/${Channel}/${year}/${month}/${day}/${contactId}`;
  return { defaultTranscriptPrefix, redactedTranscriptPrefix, nonRedactedTranscriptPrefix };
}

async function fetchS3Objects(prefixes, bucketName, s3Client) {
  const { redactedTranscriptPrefix, nonRedactedTranscriptPrefix, defaultTranscriptPrefix } = prefixes;
  try {
    const [redactedObjects, nonRedactedObjects, defaultTranscript] = await Promise.all([
      getS3ObjectKey(redactedTranscriptPrefix, bucketName, s3Client),
      getS3ObjectKey(nonRedactedTranscriptPrefix, bucketName, s3Client),
      getS3ObjectKey(defaultTranscriptPrefix, bucketName, s3Client)
    ]);
    return { redactedObjects, nonRedactedObjects, defaultTranscript };
  } catch (err) {
    console.log("error getting s3 objects ", err);
    return null;
  }
}

function selectBestS3Object(s3Objects) {
  if (!s3Objects) return null;
  
  const { redactedObjects, nonRedactedObjects, defaultTranscript } = s3Objects;
  
  if (redactedObjects?.Contents?.length) {
    console.log('Redacted object found');
    return { objects: redactedObjects, isRedacted: true };
  }
  if (nonRedactedObjects?.Contents?.length) {
    console.log('Non-Redacted object found');
    return { objects: nonRedactedObjects, isRedacted: true };
  }
  if (defaultTranscript?.Contents?.length) {
    console.log('Analysis object not found, returning default transcript');
    return { objects: defaultTranscript, isRedacted: false };
  }
  
  console.log("No matching objects found");
  return null;
}

async function retrieveAndParseS3Data(bucketName, objectKey, s3Client) {
  const getObjectParams = { Bucket: bucketName, Key: objectKey };
  console.log({ getObjectParams });
  const command = new GetObjectCommand(getObjectParams);
  const getObjectData = await s3Client.send(command);
  console.log({ getObjectData });
  const responseBody = await streamToString(getObjectData.Body);
  console.log(responseBody);
  return JSON.parse(responseBody);
}

async function processS3SentimentData(conDB, bucketName, finalObjects, isRedacted, s3Client) {
  console.log("S3 files/contents ", JSON.stringify(finalObjects));
  const matchingObject = finalObjects.Contents.find(obj => obj.Key.endsWith(".json"));
  console.log({ matchingObject });
  
  if (!matchingObject) {
    console.log("No matching key found");
    return false;
  }
  
  const responseBody = await retrieveAndParseS3Data(bucketName, matchingObject.Key, s3Client);
  
  if (!isRedacted) {
    return { type: 'connect', data: responseBody.Transcript };
  }
  
  const analysisData = await insertDataToPostContactSentiment(conDB, responseBody);
  return { type: 'analysis', data: analysisData };
}

async function getSentimentFromS3AndSaveInDatabase(conDB, bucketName, contactId, Channel, recordingId, s3Client) {
  try {
    const sqlQuery = `SELECT Location from Recordings where RecordingId = ?`;
    const result = await rds.getRecordFromRDS(conDB, sqlQuery, [recordingId]);
    
    if (!result.length) {
      console.log("No Recording found");
      return false;
    }
    
    const item = result[0];
    console.log("Recording ", item);
    
    const { year, month, day } = extractDateFromLocation(item.Location);
    console.log({ year, month, day, Channel });
    
    const prefixes = buildS3Prefixes(item.Location, Channel, year, month, day, contactId);
    const s3Objects = await fetchS3Objects(prefixes, bucketName, s3Client);
    const selectedObject = selectBestS3Object(s3Objects);
    
    if (!selectedObject) return false;
    
    return await processS3SentimentData(conDB, bucketName, selectedObject.objects, selectedObject.isRedacted, s3Client);
  } catch (error) {
    console.log("error in getSentimentFromS3AndSaveInDatabase", error);
    return false;
  }
}

async function getS3ObjectKey(prefix, bucketName, s3Client) {
  const s3Params = {
    Bucket: bucketName,
    Prefix: prefix
  };
  console.log({ s3Params });
  const command = new ListObjectsV2Command(s3Params);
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
    console.log("Error in insertDataToPostContactSentiment:", error);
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