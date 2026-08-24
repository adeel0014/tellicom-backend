const { S3Client, ListObjectsV2Command, GetObjectCommand } = require("@aws-sdk/client-s3");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
const stsClient = new STSClient();

const extractRequestParams = (event) => {
    console.log("Events:", event);
    return {
        userId: event.headers.userid || event.headers.Userid,
        contactId: event.queryStringParameters.ContactId,
        recordingId: event.queryStringParameters.recordingId,
        channel: event.queryStringParameters.channel
    };
};

const getCustomerDetails = async (userId) => {
    const con = await rds.createConnectionwithDB('omningage', false);
    const aesDecrypt = CryptoJS.AES.decrypt(userId, 'awslambda-aes-encryption-key');
    const customerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    const sql = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID, InstanceName, S3BucketName from OmniCustomerDetails where AWSCustomerID = ?`;
    const result = await rds.getRecordFromRDS(con, sql, [customerId]);
    await rds.endConnection(con);
    return result[0];
};

const createS3Client = async (customerDetails) => {
    if (!customerDetails.CrossAccountRole) {
        return new S3Client();
    }
    const stsParams = {
        RoleArn: customerDetails.CrossAccountRole,
        DurationSeconds: 1200,
        RoleSessionName: "cross-account-lambda-session"
    };
    const stsCommand = new AssumeRoleCommand(stsParams);
    const stsResults = await stsClient.send(stsCommand);
    return new S3Client({
        region: customerDetails.Region,
        credentials: {
            accessKeyId: stsResults.Credentials.AccessKeyId,
            secretAccessKey: stsResults.Credentials.SecretAccessKey,
            sessionToken: stsResults.Credentials.SessionToken
        }
    });
};

const extractDateFromLocation = (location) => {
    const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
    const matches = location.match(regex);
    if (matches && matches.length > 3) {
        return { year: matches[1], month: matches[2], day: matches[3] };
    }
    return { year: null, month: null, day: null };
};

const fetchAnalysisTranscript = async (year, month, day, contactId, bucketName, insert, s3Client) => {
    const prefix = `Analysis/Voice/Redacted/${year}/${month}/${day}/${contactId}_analysis_redacted_`;
    const prefix1 = `Analysis/Voice/${year}/${month}/${day}/${contactId}_analysis_`;
    console.log({ prefix, prefix1 });
    try {
        const [returnedKey2, returnedKey1] = await Promise.all([
            getS3ObjectKey(prefix, bucketName, s3Client),
            getS3ObjectKey(prefix1, bucketName, s3Client)
        ]);
        console.log({ returnedKey2, returnedKey1 });
        const returnedKey = returnedKey2?.Contents?.length > 0 ? returnedKey2 : returnedKey1;
        if (returnedKey?.Contents?.length > 0) {
            return `https://${bucketName}${insert}/` + returnedKey.Contents[0].Key;
        }
    } catch (err) {
        console.log("i am here the error", err);
    }
    return null;
};

const fetchVoiceRecording = async ({year, month, day, contactId, bucketName, location, index, insert, s3Client}) => {
    console.log("my channel is: VOICE");
    const recprefix = `Analysis/Voice/Redacted/${year}/${month}/${day}/${contactId}_call_recording_redacted_`;
    try {
        const returnedrecKey = await getS3ObjectKey(recprefix, bucketName, s3Client);
        console.log({ returnedrecKey });
        console.log("redacted content: ", returnedrecKey.Contents);
        if (returnedrecKey && returnedrecKey.Contents.length > 0) {
            return `https:/` + returnedrecKey.Contents[0].Key;
        }
    } catch (err) {
        console.log("i am here the error", err);
    }
    return location.replace(new RegExp(`^(.{${index}})(.)`), `$1${insert}$2`);
};

const extractS3KeyFromUrl = (url, startIndex) => {
    const parts = url.split('/');
    return parts.slice(startIndex).join('/');
};

const generatePresignedUrls = async (urls, s3BucketName, s3Client, startIndex) => {
    for (let i = 0; i < urls.length; i++) {
        const s3Key = extractS3KeyFromUrl(urls[i], startIndex);
        urls[i] = await preSignedURL(s3BucketName, s3Key, s3Client);
    }
};

const processRecordingData = async (conDB, recordingId, contactId, channel, region, s3BucketName, s3Client) => {
    const sqlQuery = `SELECT Location from Recordings where RecordingId = ?`;
    const result = await rds.getRecordFromRDS(conDB, sqlQuery, [recordingId]);
    console.log("result: ", result);
    console.log("result index 0: ", result[0]);
    
    if (result.length === 0) {
        return { Recordings: [], recTranscriptions: null };
    }
    
    const item = result[0];
    console.log("item: ", item);
    
    if (!item.Location) {
        return { Recordings: [], recTranscriptions: null };
    }
    
    const insert = `.s3.${region}.amazonaws.com`;
    console.log({ insert });
    const { year, month, day } = extractDateFromLocation(item.Location);
    const index = item.Location.indexOf("/");
    const bucketName = item.Location.substring(0, index);
    
    const recTranscriptions = [];
    const Recs = [];
    
    const transcriptUrl = await fetchAnalysisTranscript(year, month, day, contactId, bucketName, insert, s3Client);
    if (transcriptUrl) {
        recTranscriptions.push(transcriptUrl);
    }
    
    if (channel === 'VOICE') {
        const voiceUrl = await fetchVoiceRecording({year, month, day, contactId, bucketName, location: item.Location, index, insert, s3Client});
        Recs.push(voiceUrl);
    } else {
        const chatLocation = item.Location.replace(new RegExp(`^(.{${index}})(.)`), `$1${insert}$2`);
        console.log("location of item in case of chat", chatLocation);
        Recs.push(chatLocation);
    }
    
    await generatePresignedUrls(recTranscriptions, s3BucketName, s3Client, 3);
    await generatePresignedUrls(Recs, s3BucketName, s3Client, 1);
    
    console.log({ recTranscriptions, Recs });
    
    return {
        Recordings: Recs,
        recTranscriptions: recTranscriptions.length > 0 ? recTranscriptions[0] : null
    };
};

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    const { userId, contactId, recordingId, channel } = extractRequestParams(event);
    const customerDetails = await getCustomerDetails(userId);
    const s3Client = await createS3Client(customerDetails);
    const response = rds.response;
    
    if (channel === "EMAIL") {
        const emailTranscript = await getEmailThread(userId, customerDetails.InstanceName, contactId, customerDetails.S3BucketName, s3Client);
        console.log({ emailTranscript });
        response.statusCode = 200;
        response.body = JSON.stringify(emailTranscript);
        return callback(null, response);
    }
    
    const conDB = await rds.createConnectionwithDB(userId, true);
    
    try {
        const responseData = await processRecordingData(conDB, recordingId, contactId, channel, customerDetails.Region, customerDetails.S3BucketName, s3Client);
        response.statusCode = 200;
        response.body = JSON.stringify(responseData);
    } catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
    } finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }
}
async function preSignedURL(S3BucketName, res2, s3Client) {
    let params = {
        Bucket: S3BucketName,
        Key: res2
    };
    const command = new GetObjectCommand(params);
    return await getSignedUrl(s3Client, command);
}
async function getS3ObjectKey(prefix, bucketName, s3Client) {
    console.log({ prefix });
    console.log({ bucketName });
    const listParams = {
        Bucket: bucketName,
        MaxKeys: 5,
        Prefix: prefix
    };
    const command = new ListObjectsV2Command(listParams);
    return await s3Client.send(command);
}

const getEmailThread = async (UserId, instanceName, ContactId, S3BucketName, s3Client) => {
  try {
    // Get initial email data once (used later if single-email path)
    const initialEmailData = await getEmailTranscriptDate(UserId, ContactId);
    const metaDataItem = initialEmailData.metaData;

    // Extract contactAssociationId safely (avoid extra parsing later)
    let contactAssociationId = null;
    if (metaDataItem?.metadata) {
      const parsedMetadata = typeof metaDataItem.metadata === "string"
        ? JSON.parse(metaDataItem.metadata)
        : metaDataItem.metadata;
      contactAssociationId = parsedMetadata?.ContactAssociationId || null;
      // attach parsedMetadata back to metaDataItem for reuse
      metaDataItem.parsedMetadata = parsedMetadata;
    }

    console.log("ContactAssociationId:", contactAssociationId);

    if (!contactAssociationId) {
      console.log("No ContactAssociationId found, processing single email");
      // Pass metadata object to avoid re-fetching from DB inside processSingleEmail
      const singleEmail = await processSingleEmail(UserId, instanceName, ContactId, S3BucketName, s3Client, metaDataItem);
      return [singleEmail];
    }

    // Fetch all emails with same ContactAssociationId (single DB call)
    const allEmails = await getEmailsByAssociationId(UserId, contactAssociationId);
    console.log(`Found ${allEmails.length} emails in thread`);

    // Get shared data once for optimization
    const timezone = await getTimezone(UserId);

    // Process all emails in parallel
    const emailPromises = allEmails.map(emailRecord =>
      processSingleEmailOptimized(emailRecord, S3BucketName, s3Client, instanceName, timezone)
    );

    const processedEmails = await Promise.all(emailPromises);

    // Filter out any failed emails and sort by date (descending)
    const validEmails = processedEmails.filter(e => e && !e.error);
    validEmails.sort((a, b) => new Date(b.date) - new Date(a.date));

    return validEmails;

  } catch (error) {
    console.log("Error getting email thread:", error);
    return [{
      error: error.message || error,
      date: null,
      toEmail: null,
      fromEmail: null,
      subject: null,
      ccList: [],
      toList: [],
      signedURL: null,
      attachments: []
    }];
  }
};

const getEmailsByAssociationId = async (UserId, contactAssociationId) => {
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const sqlQuery = `SELECT InitiationTimestamp AS date, InitiationMethod AS method, 
                      EmailSubject AS subject, ContactAddress AS customerEmail, DNIS AS systemEmail, 
                      EmailMetadata AS metadata, ContactId FROM Reporting_Call_Detail 
                      WHERE Channel = 'EMAIL' AND EmailMetadata LIKE ?;`;

    // LIMIT can be added if you want to restrict results — kept as original behavior
    const searchPattern = `%"ContactAssociationId":"${contactAssociationId}"%`;
    const result = await rds.getRecordFromRDS(conDB, sqlQuery, [searchPattern]);

    // Parse EmailMetadata once per row to avoid re-parsing downstream
    for (const row of result) {
      if (row.metadata) {
        row.parsedMetadata = typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata;
      } else {
        row.parsedMetadata = null;
      }
    }

    await rds.endConnection(conDB);
    return result;
  } catch (error) {
    if (conDB) {
      await rds.endConnection(conDB);
    }
    console.log("Error in getEmailsByAssociationId:", error);
    throw error;
  }
};

const processSingleEmail = async (UserId, instanceName, ContactId, S3BucketName, s3Client, emailMetaDataItem = null) => {
  try {
    // If emailMetaDataItem provided, use it to avoid re-querying DB
    let metaDataItem = emailMetaDataItem;
    if (!metaDataItem) {
      const result = await getEmailTranscriptDate(UserId, ContactId);
      metaDataItem = result.metaData;
    }

    // Get date components using the timezone and already-available date
    const { year, month, day } = await getEmailDateComponents(UserId, ContactId, metaDataItem);

    // Get email transcript
    const transcriptResult = await getEmailTranscript(ContactId, year, month, day, instanceName, S3BucketName, s3Client);

    // Reuse parsed metadata if available (from getEmailsByAssociationId or passed item)
    const metadataString = metaDataItem.metadata || (metaDataItem.parsedMetadata ? JSON.stringify(metaDataItem.parsedMetadata) : null);
    const attachments = await processEmailAttachments(metadataString, S3BucketName, s3Client);
    const { ccList, toList } = extractEmailRecipients(metadataString);

    // Determine to/from emails based on method — adapt to data shape used earlier
    const { toEmail, fromEmail } = getEmailAddresses(metaDataItem);

    return {
      date: metaDataItem.date,
      toEmail,
      fromEmail,
      subject: metaDataItem.subject || null,
      ccList,
      toList,
      signedURL: transcriptResult.signedUrl || null,
      attachments
    };

  } catch (error) {
    console.log(`Error processing email ${ContactId}:`, error);
    return {
      error: error.message || error,
      date: null,
      toEmail: null,
      fromEmail: null,
      subject: null,
      ccList: [],
      toList: [],
      signedURL: null,
      attachments: []
    };
  }
};

const processSingleEmailOptimized = async (emailRecord, S3BucketName, s3Client, instanceName, timezone) => {
  try {
    // Use parsed metadata when present
    const parsedMetadata = emailRecord.parsedMetadata || (emailRecord.metadata ? JSON.parse(emailRecord.metadata) : null);

    // Compute date components once using timezone helper
    const { year, month, day } = getDateComponentsFromTimezone(emailRecord.date, timezone);

    // Process transcript and attachments in parallel
    const transcriptPromise = getEmailTranscript(emailRecord.ContactId || parsedMetadata?.ContactId, year, month, day, instanceName, S3BucketName, s3Client);
    // pass parsedMetadata (string) to processEmailAttachments to avoid reparsing
    const attachmentsPromise = processEmailAttachments(parsedMetadata ? JSON.stringify(parsedMetadata) : emailRecord.metadata, S3BucketName, s3Client);

    const [transcriptResult, attachments] = await Promise.all([transcriptPromise, attachmentsPromise]);
    
    // Extract CC and TO lists from metadata
    const { ccList, toList } = extractEmailRecipients(parsedMetadata ? JSON.stringify(parsedMetadata) : emailRecord.metadata);
    const { toEmail, fromEmail } = getEmailAddresses(emailRecord);

    return {
      date: emailRecord.date,
      toEmail,
      fromEmail,
      subject: emailRecord.subject || null,
      ccList,
      toList,
      signedURL: transcriptResult.signedUrl || null,
      attachments
    };

  } catch (error) {
    console.log(`Error processing email ${emailRecord.ContactId}:`, error);
    return {
      error: error.message || error,
      date: null,
      toEmail: null,
      fromEmail: null,
      subject: null,
      ccList: [],
      toList: [],
      signedURL: null,
      attachments: []
    };
  }
};

const getEmailTranscript = async (ContactId, year, month, day, instanceName, S3BucketName, s3Client) => {
  try {
    const prefix = `connect/${instanceName}/EmailMessages/${year}/${month}/${day}/${ContactId}_`;
    console.log("Email transcript prefix:", prefix);

    // Get S3 object key using the prefix
    const s3ObjectList = await getS3ObjectKey(prefix, S3BucketName, s3Client);

    if (!s3ObjectList?.Contents?.length) {
      console.log("No email transcript found for prefix:", prefix);
      return { signedUrl: null };
    }

    // Get the first matching object
    const objectKey = s3ObjectList.Contents[0].Key;
    console.log("Found email transcript object:", objectKey);

    // Generate signed URL for the object
    const signedUrl = await preSignedURL(S3BucketName, objectKey, s3Client);

    return { signedUrl };

  } catch (error) {
    console.log("Error getting email transcript:", error);
    return { signedUrl: null };
  }
};

// Helper functions for code reuse and resilience
const processEmailAttachments = async (metadataString, S3BucketName, s3Client) => {
  if (!metadataString) return [];

  try {
    const parsedMetadata = typeof metadataString === "string" ? JSON.parse(metadataString) : metadataString;
    if (!parsedMetadata?.Attachments?.length) return [];

    // Generate signed URLs for attachments in parallel and extract file types
    const attachmentPromises = parsedMetadata.Attachments.map(async (attachmentKey) => {
      try {
        const signedUrl = await preSignedURL(S3BucketName, attachmentKey, s3Client);
        const fileExtension = getFileExtension(attachmentKey);
        return { 
          attachmentURL: signedUrl, 
          type: fileExtension 
        };
      } catch (e) {
        console.log(`Error generating signed URL for attachment ${attachmentKey}:`, e);
        return null;
      }
    });

    const attachmentResults = await Promise.all(attachmentPromises);
    return attachmentResults.filter(result => result !== null);

  } catch (e) {
    console.log("Error parsing email metadata:", e);
    return [];
  }
};

const getFileExtension = (filePath) => {
  if (!filePath || typeof filePath !== 'string') return 'unknown';
  
  const lastDotIndex = filePath.lastIndexOf('.');
  if (lastDotIndex === -1) return 'unknown';
  
  return filePath.substring(lastDotIndex + 1).toLowerCase();
};

const extractEmailRecipients = (metadataString) => {
  if (!metadataString) return { ccList: [], toList: [] };
  
  try {
    const parsedMetadata = typeof metadataString === "string" ? JSON.parse(metadataString) : metadataString;
    const additionalRecipients = parsedMetadata?.AdditionalEmailRecipients || {};
    
    return {
      ccList: additionalRecipients.CcList || [],
      toList: additionalRecipients.ToList || []
    };
  } catch (e) {
    console.log("Error parsing email recipients:", e);
    return { ccList: [], toList: [] };
  }
};

const getEmailAddresses = (emailData) => {
  const toEmail = emailData.method === "INBOUND" ? emailData.systemEmail : emailData.customerEmail;
  const fromEmail = (emailData.method === "OUTBOUND" || emailData.method === "AGENT_REPLY") ? emailData.systemEmail : emailData.customerEmail;
  return { toEmail, fromEmail };
};

// Cache for per-process timezone lookups (simple in-memory cache)
const timezoneCache = new Map();
const getTimezone = async (UserId) => {
  if (timezoneCache.has(UserId)) return timezoneCache.get(UserId);

  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const timezoneSQL = `SELECT value FROM Admin_Configurations_V2 WHERE configName = 'Timezone'`;
    const timezoneResult = await rds.getRecordFromRDS(conDB, timezoneSQL, []);
    await rds.endConnection(conDB);
    const tz = timezoneResult[0].value;
    timezoneCache.set(UserId, tz);
    return tz;
  } catch (error) {
    if (conDB) await rds.endConnection(conDB);
    throw error;
  }
};

// Shared helper to extract year/month/day from a date string using timezone's UTC offset
const getDateComponentsFromTimezone = (dateString, timezone) => {
  // Parse UTC offset from timezone string once using helper
  const offsetMinutes = parseUtcOffsetMinutes(timezone);

  // Convert local timestamp to UTC by subtracting the offset minutes
  const localDate = new Date(dateString);
  const utcDate = new Date(localDate.getTime() - (offsetMinutes * 60 * 1000));

  const year = utcDate.getUTCFullYear().toString();
  const month = (utcDate.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = utcDate.getUTCDate().toString().padStart(2, '0');

  return { year, month, day };
};

// parse timezone "UTC +13:00" style string into minutes
const parseUtcOffsetMinutes = (timezone) => {
  if (!timezone) throw new Error("Timezone is required");
  const utcOffsetMatch = timezone.match(/UTC\s*([+-])(\d{1,2}):?(\d{2})?/i);
  if (!utcOffsetMatch) {
    throw new Error(`Unable to parse UTC offset from timezone: ${timezone}`);
  }

  const sign = utcOffsetMatch[1] === '+' ? 1 : -1;
  const hours = parseInt(utcOffsetMatch[2]);
  const minutes = parseInt(utcOffsetMatch[3] || '0');
  return sign * (hours * 60 + minutes);
};

const getEmailDateComponents = async (UserId, ContactId, emailData = null) => {
  try {
    let metaData;
    if (emailData) {
      metaData = emailData;
    } else {
      const result = await getEmailTranscriptDate(UserId, ContactId);
      metaData = result.metaData;
    }

    const timezone = await getTimezone(UserId);
    return getDateComponentsFromTimezone(metaData.date, timezone);

  } catch (error) {
    console.log("Error in getEmailDateComponents:", error);
    throw error;
  }
};

const getEmailTranscriptDate = async (UserId, ContactId) => {
  let conDB;
  try {
    const sqlQuery = `SELECT InitiationTimestamp AS date, InitiationMethod AS method, EmailSubject AS subject, 
                      ContactAddress AS customerEmail, DNIS AS systemEmail, EmailMetadata AS metadata, ContactId FROM Reporting_Call_Detail WHERE ContactId = ?`;
    const timezoneSQL = `SELECT value FROM Admin_Configurations_V2 WHERE configName = 'Timezone'`;
    conDB = await rds.createConnectionwithDB(UserId, true);

    // run both queries in parallel
    const [timezoneResult, result] = await Promise.all([
      rds.getRecordFromRDS(conDB, timezoneSQL, []),
      rds.getRecordFromRDS(conDB, sqlQuery, [ContactId])
    ]);

    if (result.length === 0) {
      await rds.endConnection(conDB);
      throw new Error('No data found for ContactId');
    }

    const timezone = timezoneResult[0].value;
    const item = result[0];

    // parse metadata once and attach parsedMetadata
    if(item.metadata){
      item.parsedMetadata = typeof item.metadata === "string" ? JSON.parse(item.metadata) : item.metadata;
    }
    else{
      item.parsedMetadata = null
    }
    // Convert local timestamp to UTC using shared parser
    const offsetMinutes = parseUtcOffsetMinutes(timezone);
    const localDate = new Date(item.date);
    const utcDate = new Date(localDate.getTime() - (offsetMinutes * 60 * 1000));

    const year = utcDate.getUTCFullYear().toString();
    const month = (utcDate.getUTCMonth() + 1).toString().padStart(2, '0');
    const day = utcDate.getUTCDate().toString().padStart(2, '0');

    console.log({ year, month, day });

    await rds.endConnection(conDB);
    return { year, month, day, metaData: item };

  } catch (error) {
    if (conDB) {
      await rds.endConnection(conDB);
    }
    console.log("Error in getEmailTranscriptDate:", error);
    throw error;
  }
};