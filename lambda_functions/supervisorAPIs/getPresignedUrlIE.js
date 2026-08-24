const { S3Client, ListObjectsV2Command, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Events:", event);
  
  const { UserId, ContactId, RecordingId, channel } = extractRequestParams(event);
  const { s3Client, S3BucketName, Region } = await initializeS3Client(UserId);
  const response = rds.response;
  
  // Handle EMAIL channel separately
  if (channel === "EMAIL") {
    return await handleEmailChannel(UserId, ContactId, S3BucketName, s3Client, response, callback);
  }
  
  // Handle VOICE/CHAT channels
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const recordingData = await processRecordingChannel(conDB, RecordingId, ContactId, channel, S3BucketName, Region, s3Client);
    
    response.statusCode = 200;
    response.body = JSON.stringify(recordingData);
    callback(null, response);
  } catch (error) {
    console.log({ error });
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  } finally {
    if (conDB) await rds.endConnection(conDB);
  }
};

// Extract request parameters from event
function extractRequestParams(event) {
  return {
    UserId: event.headers.userid || event.headers.Userid,
    ContactId: event.queryStringParameters.ContactId,
    RecordingId: event.queryStringParameters.recordingId,
    channel: event.queryStringParameters.channel
  };
}

// Initialize S3 client with cross-account role if available
async function initializeS3Client(UserId) {
  const tokenData = await rds.getTokenForCrossRoleAccount(UserId, undefined, 1200);
  console.log({ getTokenData: tokenData });
  
  const s3Client = tokenData.stsResp
    ? new S3Client({
        region: tokenData.Region,
        credentials: {
          accessKeyId: tokenData.stsResp.Credentials.AccessKeyId,
          secretAccessKey: tokenData.stsResp.Credentials.SecretAccessKey,
          sessionToken: tokenData.stsResp.Credentials.SessionToken
        }
      })
    : new S3Client();
  
  return {
    s3Client,
    S3BucketName: tokenData.SecretData.S3BucketName,
    Region: tokenData.Region
  };
}

// Handle EMAIL channel requests
async function handleEmailChannel(UserId, ContactId, S3BucketName, s3Client, response, callback) {
  const emailThreadResponse = await getEmailThread(UserId, ContactId, S3BucketName, s3Client);
  console.log({ emailThreadResponse });
  response.statusCode = 200;
  response.body = JSON.stringify(emailThreadResponse);
  return callback(null, response);
}

// Process VOICE/CHAT channel recordings
async function processRecordingChannel(conDB, RecordingId, ContactId, channel, S3BucketName, Region, s3Client) {
  const recording = await getRecordingLocation(conDB, RecordingId);
  if (!recording) {
    return { Recordings: [], recTranscriptions: null };
  }
  
  const dateParts = extractDateFromPath(recording.Location);
  const bucketName = extractBucketName(recording.Location);
  const s3Domain = `.s3.${Region}.amazonaws.com`;
  
  const [transcriptUrl, recordingUrl] = await Promise.all([
    getTranscriptUrl(ContactId, dateParts, bucketName, s3Domain, S3BucketName, s3Client),
    getRecordingUrl({ location: recording.Location, ContactId, channel, dateParts, bucketName, s3Domain, S3BucketName, s3Client })
  ]);
  
  console.log({ recTranscriptions: transcriptUrl, Recordings: recordingUrl });
  
  return {
    Recordings: recordingUrl ? [recordingUrl] : [],
    recTranscriptions: transcriptUrl
  };
}

// Fetch recording location from database
async function getRecordingLocation(conDB, RecordingId) {
  const sqlQuery = `SELECT Location from Recordings where RecordingId = ?`;
  const result = await rds.getRecordFromRDS(conDB, sqlQuery, [RecordingId]);
  console.log("result: ", result);
  
  if (!result.length || !result[0].Location) return null;
  
  console.log("item: ", result[0]);
  return result[0];
}

// Extract date components from S3 path
function extractDateFromPath(location) {
  const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
  const matches = location.match(regex);
  
  if (matches && matches.length > 3) {
    const dateParts = { year: matches[1], month: matches[2], day: matches[3] };
    console.log({ date: `${dateParts.year}/${dateParts.month}/${dateParts.day}`, ...dateParts });
    return dateParts;
  }
  
  return { year: null, month: null, day: null };
}

// Extract bucket name from location path
function extractBucketName(location) {
  const index = location.indexOf("/");
  return index > 0 ? location.substring(0, index) : null;
}

// Get transcript URL (redacted or non-redacted)
async function getTranscriptUrl(ContactId, dateParts, bucketName, s3Domain, S3BucketName, s3Client) {
  const { year, month, day } = dateParts;
  if (!year || !bucketName) return null;
  
  const redactedPrefix = `Analysis/Voice/Redacted/${year}/${month}/${day}/${ContactId}_analysis_redacted_`;
  const nonRedactedPrefix = `Analysis/Voice/${year}/${month}/${day}/${ContactId}_analysis_`;
  
  console.log({ prefix: redactedPrefix, prefix1: nonRedactedPrefix });
  
  try {
    const [redacted, nonRedacted] = await Promise.all([
      getS3ObjectKey(redactedPrefix, bucketName, s3Client),
      getS3ObjectKey(nonRedactedPrefix, bucketName, s3Client)
    ]);
    
    console.log({ returnedKey2: redacted, returnedKey1: nonRedacted });
    
    const selectedKey = redacted.Contents?.length > 0 ? redacted : nonRedacted;
    if (!selectedKey?.Contents?.length) return null;
    
    const s3Url = `https://${bucketName}${s3Domain}/${selectedKey.Contents[0].Key}`;
    const s3Key = extractS3KeyFromUrl(s3Url, 3);
    return await preSignedURL(S3BucketName, s3Key, s3Client);
  } catch (err) {
    console.log("Error getting transcript:", err);
    return null;
  }
}

// Get recording URL (redacted for VOICE, original for CHAT)
async function getRecordingUrl({location, ContactId, channel, dateParts, bucketName, s3Domain, S3BucketName, s3Client}) {
  const { year, month, day } = dateParts;
  
  if (channel === "VOICE" && year && bucketName) {
    console.log("my channel is:", channel);
    const redactedPrefix = `Analysis/Voice/Redacted/${year}/${month}/${day}/${ContactId}_call_recording_redacted_`;
    
    try {
      const redactedRec = await getS3ObjectKey(redactedPrefix, bucketName, s3Client);
      console.log({ returnedrecKey: redactedRec, "redacted content": redactedRec.Contents });
      
      if (redactedRec?.Contents?.length > 0) {
        const s3Url = `https:/${redactedRec.Contents[0].Key}`;
        const s3Key = extractS3KeyFromUrl(s3Url, 1);
        return await preSignedURL(S3BucketName, s3Key, s3Client);
      }
    } catch (err) {
      console.log("Error getting redacted recording:", err);
    }
  }
  
  // Fallback to original location
  const modifiedLocation = insertS3Domain(location, s3Domain);
  console.log("location of item in case of chat", modifiedLocation);
  const s3Key = extractS3KeyFromUrl(modifiedLocation, 1);
  return await preSignedURL(S3BucketName, s3Key, s3Client);
}

// Insert S3 domain into location path
function insertS3Domain(location, s3Domain) {
  const index = location.indexOf("/");
  return location.replace(new RegExp(`^(.{${index}})(.)`)  , `$1${s3Domain}$2`);
}

// Extract S3 key from URL by removing protocol and domain parts
function extractS3KeyFromUrl(url, skipParts) {
  const parts = url.split("/");
  return parts.slice(skipParts).join("/");
}
// Generate presigned URL for S3 object
async function preSignedURL(S3BucketName, key, s3Client) {
  const params = { Bucket: S3BucketName, Key: key };
  const command = new GetObjectCommand(params);
  return await getSignedUrl(s3Client, command);
}

// List S3 objects with given prefix
async function getS3ObjectKey(prefix, bucketName, s3Client) {
  console.log({ prefix, bucketName });
  const params = { Bucket: bucketName, Prefix: prefix, MaxKeys: 5 };
  const command = new ListObjectsV2Command(params);
  return await s3Client.send(command);
}

const getEmailThread = async (UserId, ContactId, S3BucketName, s3Client) => {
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
      const singleEmail = await processSingleEmail(UserId, ContactId, S3BucketName, s3Client, metaDataItem);
      return [singleEmail];
    }

    // Fetch all emails with same ContactAssociationId (single DB call)
    const allEmails = await getEmailsByAssociationId(UserId, contactAssociationId);
    console.log(`Found ${allEmails.length} emails in thread`);

    // Get shared data once for optimization
    const [instanceName, timezone] = await Promise.all([
      getInstanceName(UserId),
      getTimezone(UserId)
    ]);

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

const processSingleEmail = async (UserId, ContactId, S3BucketName, s3Client, emailMetaDataItem = null) => {
  try {
    // If emailMetaDataItem provided, use it to avoid re-querying DB
    let metaDataItem = emailMetaDataItem;
    if (!metaDataItem) {
      const result = await getEmailTranscriptDate(UserId, ContactId);
      metaDataItem = result.metaData;
    }

    // Get date components using the timezone and already-available date
    const { year, month, day } = await getEmailDateComponents(UserId, ContactId, metaDataItem);
    const instanceName = await getInstanceName(UserId);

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

const getInstanceName = async (UserId) => {
  try {
    const sqlQuery = `SELECT InstanceName from OmniCustomerDetails where AWSCustomerID = ?`;
    const customerId = rds.decrypt(UserId);
    const conDB = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(conDB, sqlQuery, [customerId]);
    await rds.endConnection(conDB);
    if (result.length > 0) {
      console.log("Instance Name item: ", result[0]);
      return result[0].InstanceName;
    }
    return null;
  } catch (error) {
    console.log("Error in getInstanceName:", error);
    throw error;
  }
};