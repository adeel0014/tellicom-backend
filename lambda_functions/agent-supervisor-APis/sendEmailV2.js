const nodemailer = require('rds/node_modules/nodemailer');
const rds = require("rds");
const { S3Client, GetObjectCommand, HeadObjectCommand, CopyObjectCommand } = require("@aws-sdk/client-s3");
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const qs = require('rds/node_modules/qs');
const CryptoJS = require('rds/node_modules/crypto-js');
const s3Client = new S3Client();

// Structured logging helper (same pattern as getEmailV2.js)
function logEmailSending(event, emailMetadata = {}, additionalData = {}) {
  const logEntry = {
    timestamp: new Date().toISOString(),
    event,
    ...emailMetadata,
    ...additionalData
  };
  if (event === 'invalid_payload' || event.includes('error')) {
    console.error('[EmailSending]', JSON.stringify(logEntry));
  } else if (event === 'payload_warnings' || event.includes('warning')) {
    console.warn('[EmailSending]', JSON.stringify(logEntry));
  } else {
    console.log('[EmailSending]', JSON.stringify(logEntry));
  }
}

// Email utility helpers (same pattern as getEmailV2.js)
function extractEmailAddress(emailString) {
  try {
    if (!emailString || typeof emailString !== 'string') return '';
    const trimmed = emailString.trim();
    if (!trimmed) return '';
    
    // Extract email from angle brackets format: "Name <email@domain.com>"
    const EMAIL_IN_BRACKETS_REGEX = /<([^>]+@[^>]+)>/;
    const match = EMAIL_IN_BRACKETS_REGEX.exec(trimmed);
    if (match?.[1]) return match[1].trim();
    
    // Check if it's a simple valid email format
    const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (SIMPLE_EMAIL_REGEX.exec(trimmed)) return trimmed;
    
    if (trimmed.includes('@')) return trimmed;
    return '';
  } catch (error) {
    console.error('Error in extractEmailAddress:', { error: error.message, emailString });
    return '';
  }
}

function normalizeEmailAddresses(addresses) {
  try {
    if (!Array.isArray(addresses)) return [];
    return addresses.map(addr => extractEmailAddress(addr)).filter(email => email);
  } catch (error) {
    console.error('Error in normalizeEmailAddresses:', { error: error.message, addresses });
    return [];
  }
}

function cleanSubject(subject) {
  try {
    if (!subject || typeof subject !== 'string') return '';
    return subject.replace(/^(RE:|Re:|FWD:|Fwd:)\s*/gi, '').trim();
  } catch (error) {
    console.error('Error in cleanSubject:', { error: error.message, subject });
    return subject || '';
  }
}

function isValidEmail(email) {
  return email && typeof email === 'string' && email.includes('@');
}

function validateRequiredString(value, fieldName) {
  if (!value || typeof value !== 'string') {
    return `Missing or invalid ${fieldName}`;
  }
  return null;
}

function validateRequiredEmailField(value, fieldName) {
  if (!value || typeof value !== 'string') {
    return `Missing or invalid ${fieldName}`;
  }
  if (!value.includes('@')) {
    return `Missing or invalid ${fieldName}`;
  }
  return null;
}

function isValidEmailArray(emails, allowEmpty) {
  if (!Array.isArray(emails)) return { valid: false, error: 'must be an array' };
  if (!allowEmpty && emails.length === 0) return { valid: false, error: 'cannot be empty' };
  
  const invalidEmails = emails.filter(addr => {
    if (allowEmpty && !addr) return false;
    return !isValidEmail(addr);
  });
  
  if (invalidEmails.length > 0) {
    return { valid: false, error: `${invalidEmails.length} invalid`, count: invalidEmails.length };
  }
  return { valid: true };
}

function validateEmailArrayField(fieldValue, fieldName, allowEmpty) {
  const result = isValidEmailArray(fieldValue, allowEmpty);
  if (!result.valid) {
    if (result.error === 'must be an array') {
      return `${fieldName} must be an array`;
    }
    if (result.error === 'cannot be empty') {
      return `${fieldName} cannot be empty`;
    }
    return `Invalid email addresses in ${fieldName}: ${result.error}`;
  }
  return null;
}

function validateAttachmentKeys(attachmentKeys) {
  if (!attachmentKeys) return null;
  if (!Array.isArray(attachmentKeys) && typeof attachmentKeys !== 'string') {
    return 'attachmentKeys must be an array or string';
  }
  return null;
}

function validatePayload(payload) {
  const errors = [];

  if (!payload || typeof payload !== 'object') {
    return { isValid: false, errors: ['Invalid payload: must be an object'] };
  }

  const userIdError = validateRequiredString(payload.userId, 'userId');
  if (userIdError) errors.push(userIdError);

  const fromError = validateRequiredEmailField(payload.from, 'from email address');
  if (fromError) errors.push(fromError);

  const subjectError = validateRequiredString(payload.subject, 'subject');
  if (subjectError) errors.push(subjectError);

  const bodyTextError = validateRequiredString(payload.bodyText, 'bodyText');
  if (bodyTextError) errors.push(bodyTextError);

  const toAddressesError = validateEmailArrayField(payload.toAddresses, 'toAddresses', false);
  if (toAddressesError) errors.push(toAddressesError);

  const ccAddressesError = validateEmailArrayField(payload.ccAddresses, 'ccAddresses', true);
  if (ccAddressesError) errors.push(ccAddressesError);

  const bccAddressesError = validateEmailArrayField(payload.bccAddresses, 'bccAddresses', true);
  if (bccAddressesError) errors.push(bccAddressesError);

  const attachmentKeysError = validateAttachmentKeys(payload.attachmentKeys);
  if (attachmentKeysError) errors.push(attachmentKeysError);

  return { isValid: errors.length === 0, errors };
}

// Retry logic with exponential backoff for S3 operations
async function retryS3Operation(operation, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt === maxRetries) throw error;
      const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
      logEmailSending('s3_retry', {}, { attempt, delay, errorMessage: error.message });
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

// Concurrency control for parallel attachment uploads
async function uploadAttachmentsWithConcurrency(attachments, userEmail, draftId, accessToken, concurrency = 3) {
  try {
    const results = [];
    for (let i = 0; i < attachments.length; i += concurrency) {
      const batch = attachments.slice(i, i + concurrency);
      const batchResults = await Promise.allSettled(
        batch.map(item => handleAttachmentUpload(item, userEmail, draftId, accessToken).catch(err => ({ error: err.message, filename: item.name || item.filename })))
      );
      results.push(...batchResults);
    }
    return results;
  } catch (error) {
    console.error('Error in uploadAttachmentsWithConcurrency:', { error: error.message, attachments: attachments?.length, userEmail, draftId, concurrency });
    throw error;
  }
}

// Constants for upload session handling
const UPLOAD_SESSION_THRESHOLD_BYTES = 3 * 1024 * 1024; // 3MB threshold
const MAX_RETRIES = 2;
const RETRY_DELAY = 1000; // 1 second

// Create upload session for large attachments
async function createUploadSession(userEmail, draftId, attachmentName, size, accessToken) {
  try {
    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(userEmail)}/messages/${encodeURIComponent(draftId)}/attachments/createUploadSession`;
    const response = await axios.post(
      url, 
      { 
        attachmentItem: { 
          attachmentType: 'file', 
          name: attachmentName, 
          size 
        } 
      }, 
      { 
        headers: { Authorization: `Bearer ${accessToken}` }, 
        timeout: 10000 
      }
    );
    return response.data;
  } catch (error) {
    console.error('Error in createUploadSession:', { error: error.message, userEmail, draftId, attachmentName, size });
    logEmailSending('upload_session_error', {}, { attachmentName, errorMessage: error.message });
    throw error;
  }
}

// Upload file directly using upload session with proper chunking
async function uploadFileToSession(uploadUrl, buffer, filename) {
  try {
    const totalSize = buffer.length;

    // Use 320KB multiples as recommended by Microsoft Graph
    const CHUNK_SIZE = 320 * 1024 * 16; // ~5MB chunks (320KB * 16)
    const maxAttemptsPerChunk = MAX_RETRIES + 1;
    
    let uploadedBytes = 0;
    let finalAttachmentData = null;

    // Helper to perform a PUT of a single range with retry logic
    async function putRange(start, end, chunkBuffer, attempt = 1) {
      const contentRange = `bytes ${start}-${end}/${totalSize}`;
      try {
        const res = await axios.put(uploadUrl, chunkBuffer, {
          headers: {
            'Content-Length': chunkBuffer.length,
            'Content-Range': contentRange,
            'Content-Type': 'application/octet-stream'
          },
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          timeout: 120000 // 2 minutes per chunk
        });
        return res;
        
      } catch (err) {
        logEmailSending('chunk_upload_warning', {}, { contentRange, attempt, errorMessage: err.message });
        
        if (attempt < maxAttemptsPerChunk) {
          const wait = RETRY_DELAY * attempt;
          logEmailSending('chunk_retry', {}, { contentRange, wait });
          await new Promise(r => setTimeout(r, wait));
          return putRange(start, end, chunkBuffer, attempt + 1);
        }
        throw new Error(`Failed to upload chunk ${contentRange} after ${maxAttemptsPerChunk} attempts: ${err.message}`);
      }
    }

    // Upload all chunks sequentially
    while (uploadedBytes < totalSize) {
      const chunkStart = uploadedBytes;
      const chunkEnd = Math.min(uploadedBytes + CHUNK_SIZE - 1, totalSize - 1);
      const chunkBuffer = buffer.slice(chunkStart, chunkEnd + 1);
      
      const response = await putRange(chunkStart, chunkEnd, chunkBuffer);
      
      // Check response status and handle accordingly
      if (response.status === 202) {
        // Intermediate chunk - continue uploading
      } else if (response.status === 200 || response.status === 201) {
        // Final chunk or completion
        if (response.data && (response.data.id || response.data.name)) {
          finalAttachmentData = response.data;
        }
      }
      uploadedBytes = chunkEnd + 1;
    }

    // Verify upload completion
    if (uploadedBytes >= totalSize) {
      return finalAttachmentData || { name: filename, size: totalSize };
    } else {
      throw new Error(`Upload incomplete for ${filename}: ${uploadedBytes}/${totalSize} bytes uploaded`);
    }

  } catch (error) {
    console.error('Error in uploadFileToSession:', { error: error.message, uploadUrl: uploadUrl?.substring(0, 50), bufferSize: buffer?.length, filename });
    logEmailSending('file_upload_error', {}, { filename, errorMessage: error.message });
    throw error;
  }
}

// Handle attachment upload (small or large)
async function handleAttachmentUpload(attachment, userEmail, draftId, accessToken) {
  try {
    let buffer;
    let size;
    
    // Handle different attachment types
    if (attachment.contentBytes) {
      // Base64 attachment
      buffer = Buffer.from(attachment.contentBytes, 'base64');
      size = buffer.length;
    } else if (attachment.content) {
      // Legacy format
      buffer = Buffer.from(attachment.content, 'base64');
      size = buffer.length;
    } else {
      throw new Error('Attachment missing content data');
    }
    
    const filename = attachment.name || attachment.filename || 'unnamed_attachment';
    
    if (size < UPLOAD_SESSION_THRESHOLD_BYTES) {
      // Small attachment - use existing contentBytes method
      const attachmentOptions = {
        method: 'POST',
        url: `https://graph.microsoft.com/v1.0/users/${userEmail}/messages/${draftId}/attachments`,
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: 15000, 
        data: {
          "@odata.type": "#microsoft.graph.fileAttachment",
          "name": filename,
          "contentBytes": attachment.contentBytes || attachment.content,
          "isInline": attachment.isInline || false,
          "contentId": attachment.contentId || undefined
        }
      };
      
      const response = await axios(attachmentOptions);
      return response.data;
      
    } else {
      // Large attachment - use upload session
      const uploadSession = await createUploadSession(userEmail, draftId, filename, size, accessToken);
      const uploadResult = await uploadFileToSession(uploadSession.uploadUrl, buffer, filename);
      return uploadResult;
    }
    
  } catch (error) {
    console.error('Error in handleAttachmentUpload:', { error: error.message, filename: attachment?.name || attachment?.filename, userEmail, draftId, size });
    logEmailSending('attachment_upload_error', {}, { errorMessage: error.message });
    throw error;
  }
}

// Function to update Email_Activity with conversationId and OutlookMessageID
async function updateEmailActivityWithConversationData(con, activityId, conversationId, outlookMessageId) {
  try {
    // First get the existing record to merge conversationId into Attributes
    const selectQuery = "SELECT Attributes FROM Email_Activity WHERE ActivityId = ? LIMIT 1";
    const existingRecord = await rds.getRecordFromRDS(con, selectQuery, [activityId]);

    if (existingRecord.length > 0) {
      let attributes = {};
      try {
        attributes = JSON.parse(existingRecord[0].Attributes || '{}');
      } catch (parseError) {
        logEmailSending('attribute_parse_warning', { activityId }, { errorMessage: parseError.message });
        attributes = {};
      }
      
      // Add conversationId to attributes
      attributes.conversationId = conversationId;
      
      // Update the record with new attributes and OutlookMessageID
      const updateQuery = "UPDATE Email_Activity SET Attributes = ?, OutlookMessageID = ? WHERE ActivityId = ?;";
      const updateResult = await rds.getRecordFromRDS(con, updateQuery, [JSON.stringify(attributes), outlookMessageId, activityId]);
      return updateResult;
    } else {
      logEmailSending('activity_not_found_warning', { activityId }, {});
      return null;
    }
  } catch (error) {
    logEmailSending('activity_update_error', { activityId }, { errorMessage: error.message });
    return null;
  }
}

// Function to copy attachment to new S3 key structure
async function copyAttachmentToNewKey(originalKey, customerId, conversationId, newKey) {
  try {
    await retryS3Operation(async () => {
      const copyCommand = new CopyObjectCommand({
        Bucket: process.env.EmailBucketV2,
        CopySource: `${process.env.EmailBucketV2}/${originalKey}`,
        Key: `${customerId}/${conversationId}/${newKey}`
      });
      return await s3Client.send(copyCommand);
    });
    return true;
  } catch (error) {
    console.error('Error in copyAttachmentToNewKey:', { error: error.message, originalKey, customerId, conversationId, newKey });
    logEmailSending('s3_copy_error', { customerId, conversationId }, { originalKey, errorMessage: error.message });
    return false;
  }
}

// Function to fetch conversation and get latest message ID
async function fetchConversationAndGetLatestId(accessToken, userEmail, conversationId) {
  try {
    const options = {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      url: `https://graph.microsoft.com/v1.0/users/${userEmail}/messages?$filter=conversationId eq '${conversationId}'&$select=id,sentDateTime`,
      timeout: 15000
    };
    
    const response = await axios(options);
    
    if (response.data.value && response.data.value.length > 0) {
      // Sort messages by sentDateTime to get the latest one
      const sortedMessages = response.data.value.sort((a, b) => new Date(b.sentDateTime) - new Date(a.sentDateTime));
      const latestMessage = sortedMessages[0];
      console.log(`Found latest message ID: ${latestMessage.id} from ${response.data.value.length} messages`);
      return latestMessage.id;
    } else {
      logEmailSending('no_messages_warning', { conversationId, userEmail }, {});
      return null;
    }
  } catch (error) {
    logEmailSending('fetch_conversation_error', { conversationId, userEmail }, { errorMessage: error.message, status: error.response?.status });
    return null;
  }
};

// Helper function that takes a stream and returns a buffer
let decryptAES = (encryptedBase64, key) => {
  let aesDecrypt = CryptoJS.AES.decrypt(encryptedBase64, key);
  return aesDecrypt.toString(CryptoJS.enc.Utf8);
};

function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const buffers = [];
    stream.on("error", reject);
    stream.on("data", (data) => buffers.push(data));
    stream.on("end", () => resolve(Buffer.concat(buffers)));
  });
}
async function getAttachments(attachmentKeys, customerId, conversationId) {
  try {
    const attachmentKeysList = []
    if (attachmentKeys.length > 0) {
      const batchSize = 5;
      for (let i = 0; i < attachmentKeys.length; i += batchSize) {
        const batch = attachmentKeys.slice(i, i + batchSize);
        const batchResults = await Promise.allSettled(
          batch.map(async (item) => {
            let finalKey;
            
            if (conversationId) {
              const firstKey = `${customerId}/${conversationId}/${item}`;
              
              try {
                await retryS3Operation(async () => {
                  const headCommand = new HeadObjectCommand({
                    Bucket: process.env.EmailBucketV2,
                    Key: firstKey
                  });
                  return await s3Client.send(headCommand);
                });
                finalKey = firstKey;
              } catch (headError) {
                console.log("First attachment key not found, trying legacy key: ", { headError });
                try {
                  await retryS3Operation(async () => {
                    const legacyHeadCommand = new HeadObjectCommand({
                      Bucket: process.env.EmailBucketV2,
                      Key: item
                    });
                    return await s3Client.send(legacyHeadCommand);
                  });
                  finalKey = item;
                } catch (legacyError) {
                  logEmailSending('attachment_not_found_warning', { customerId, conversationId }, { key: item });
                  throw legacyError;
                }
              }
            } else {
              finalKey = item;
            }
            
            const data = await retryS3Operation(async () => {
              const command = new GetObjectCommand({
                Bucket: process.env.EmailBucketV2,
                Key: finalKey
              });
              return await s3Client.send(command);
            });
            const buff = await streamToBuffer(data.Body);
            return {
              filename: item,
              content: buff.toString("base64"),
              encoding: 'base64'
            };
          })
        );
        
        batchResults.forEach((result) => {
          if (result.status === 'fulfilled') {
            attachmentKeysList.push(result.value);
          }
        });
      }
      return attachmentKeysList;
    }
    else {
      return attachmentKeysList;
    }
  } catch (error) {
    console.error('Error in getAttachments:', { error: error.message, attachmentKeys: attachmentKeys?.length, customerId, conversationId });
    throw error;
  }
}

const RemoveFwdReplyFromSuject = (subject) => cleanSubject(subject);
const getCustomerCredentials = async (payload) => {
  try {
    const conDB = await rds.createConnectionwithDB(payload.userId, false);
    const sql_query = `SELECT UserName, ServiceProvider, ClientId, ClientSecret, TenantId, SmtpHostName, SmtpPort, EmailPassword from Organization_Email where UserName=?`;
    const result = await rds.getRecordFromRDS(conDB, sql_query, [payload.from])
    await rds.endConnection(conDB);

    return result;
  } catch (error) {
    logEmailSending('credentials_fetch_error', { userId: payload.userId }, { errorMessage: error.message });
    throw error;
  }
}

function transformEmailAddresses(toAddresses, ccAddresses, bccAddresses) {
  try {
    return {
      toAddressesSend: toAddresses?.map(item => ({ emailAddress: { address: item } })),
      ccAddressesSend: ccAddresses?.map(item => ({ emailAddress: { address: item } })),
      bccAddressesSend: bccAddresses?.map(item => ({ emailAddress: { address: item } }))
    };
  } catch (error) {
    console.error('Error in transformEmailAddresses:', { error: error.message, toAddresses, ccAddresses, bccAddresses });
    return { toAddressesSend: [], ccAddressesSend: [], bccAddressesSend: [] };
  }
}

async function processSignatureImages(bodyText, signatureBody) {
  try {
    let finalBody = `<div>${bodyText}${signatureBody}</div>`;
    let SignatureImages = [];
    if (finalBody.split('src').length > 1) {
      let lengthImages = finalBody.split('src').length - 1;
      for (let i = 0; i < lengthImages; i++) {
        let filename = `${Date.now()}${i}-image.png`;
        const srcPatterns = ['src="data:', "src='data:"];
        for (const pattern of srcPatterns) {
          if (finalBody.includes(pattern)) {
            finalBody = await handleOutlookSignatureImages(pattern, finalBody, SignatureImages, filename);
            break;
          }
        }
      }
    }
    return { finalBody, SignatureImages };
  } catch (error) {
    console.error('Error in processSignatureImages:', { error: error.message, bodyText: bodyText?.substring(0, 100) });
    return { finalBody: bodyText, SignatureImages: [] };
  }
}

async function manageEmailThread(threadContext) {
  try {
    const { payload, con, fromEmail, toEmail, subject, timeNow, dbHtmlBody, messageText, timezone, contactId } = threadContext;
    let active;
    if (payload.threadId) {
    const sql = `SELECT ThreadId FROM Email_Thread WHERE IsActive=? AND ThreadId=?`;
    active = await rds.getRecordFromRDS(con, sql, [1, Number(payload.threadId)]);
  } else {
    const sql = `SELECT ThreadId FROM Email_Thread WHERE IsActive=? AND ToEmail=? AND FromEmail=? AND subject=? ORDER BY ThreadId ASC`;
    active = await rds.getRecordFromRDS(con, sql, [1, fromEmail, toEmail, subject.trim()]);
  }

  let threadId, activityId;
  if (active.length > 0) {
    threadId = active[0].ThreadId;
    const activityResult = await DumpIntoEmailActivity(threadId, con, payload, dbHtmlBody, messageText, timezone, contactId);
    activityId = activityResult.insertId;
    console.log({ activityResult });
    
    if (!payload?.autoResponse) {
      const isReplyOrForward = payload?.replyAll || payload?.isForwarded || 
                              payload?.SendType === 'REPLY' || payload?.SendType === 'FORWARD' ||
                              payload?.subject?.startsWith('Re:') || payload?.subject?.startsWith('FWD:');
      if (!isReplyOrForward) {
        const query = "UPDATE Email_Activity set Status=? where ThreadId=" + threadId + " AND (Status=? OR Status=?)";
        await rds.getRecordFromRDS(con, query, ['complete', 'InProgress', 'Routed']);
      }
    }
  } else {
    const sql = `INSERT INTO Email_Thread (FromEmail,ToEmail,subject,InitiationMethod,DateTime) VALUES (?,?,?,?,?)`;
    const field = [extractEmailAddress(toEmail) || toEmail, extractEmailAddress(fromEmail) || fromEmail, subject, 'OUTBOUND', timeNow];
    const result = await rds.getRecordFromRDS(con, sql, field);
    threadId = result.insertId;
    const activityResult = await DumpIntoEmailActivity(threadId, con, payload, dbHtmlBody, messageText, timezone, contactId);
    activityId = activityResult.insertId;
    }
    return { threadId, activityId };
  } catch (error) {
    console.error('Error in manageEmailThread:', { error: error.message, threadContext });
    throw error;
  }
}

const handleOutlookSignatureImages = async (splitterHtml, finalBody, SignatureImages, filename) => {
  let imageLink = finalBody.split(splitterHtml)[1].split('>')[0]
  const base64Data = `data:${imageLink}`.replace(/^data:image\/\w+;base64,/, '');
  const base64Image = Buffer.from(base64Data, 'base64').toString('base64');
  SignatureImages.push({
    '@odata.type': '#microsoft.graph.fileAttachment',
    name: filename,
    contentBytes: base64Image,
    isInline: true,
    contentId: filename
  })
  if (splitterHtml.includes('\'')) {
    finalBody = finalBody.replace(`data:${finalBody.split(splitterHtml)[1].split('>')[0]}`, `cid:${filename}'"`)
  }
  else {
    finalBody = finalBody.replace(`data:${finalBody.split(splitterHtml)[1].split('>')[0]}`, `cid:${filename}"`)
  }
  return finalBody;
}
function isReplyOrForwardEmail(payload) {
  return payload?.autoResponse || payload?.subject.startsWith('Re:') || payload?.subject.startsWith('FWD:');
}

async function prepareMessageId(payload, accessToken) {
  if (!payload?.autoResponse) {
    payload.messageId = payload.messageIdOutlook;
  }
  if (payload.conversationId && !payload?.autoResponse) {
    const latestMessageId = await fetchConversationAndGetLatestId(accessToken, payload.from, payload.conversationId);
    if (latestMessageId) {
      payload.messageId = latestMessageId;
    }
  }
}

function buildReplyAllRequest(payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend) {
  return {
    method: 'POST',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${payload.from}/mailFolders/inbox/messages/${payload.messageId}/createReplyAll`,
    data: {
      "comment": `${finalBody}<div class="omnithread-${threadId}-end"></div>`,
      "message": {
        "toRecipients": toAddressesSend,
        "ccRecipients": ccAddressesSend,
        "bccRecipients": bccAddressesSend,
        "from": {
          "emailAddress": {
            "address": payload.onBehalfOf ? payload.onBehalfOf : payload.from.trim()
          }
        }
      },
      "saveToSentItems": "true"
    }
  };
}

function buildForwardRequest({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, contactId}) {
  if (!payload.messageId) {
    logEmailSending('forward_missing_messageId_warning', { contactId, threadId: payload.threadId }, {});
  }
  return {
    method: 'POST',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${payload.from}/mailFolders/inbox/messages/${payload.messageId}/createForward`,
    data: {
      "message": {
        "body": {
          "contentType": "HTML",
          "content": `${finalBody}<div class="omnithread-${threadId}-end"></div>`
        },
        "toRecipients": toAddressesSend,
        "ccRecipients": ccAddressesSend,
        "bccRecipients": bccAddressesSend,
      }
    }
  };
}

function buildReplyRequest(payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend) {
  return {
    method: 'POST',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${payload.from}/mailFolders/inbox/messages/${payload.messageId}/createReply`,
    data: {
      "comment": `${finalBody}<div class="omnithread-${threadId}-end"></div>`,
      "message": {
        "toRecipients": toAddressesSend,
        "ccRecipients": ccAddressesSend,
        "bccRecipients": bccAddressesSend,
        "from": {
          "emailAddress": {
            "address": payload.onBehalfOf ? payload.onBehalfOf : payload.from.trim()
          }
        }
      },
      "saveToSentItems": "true"
    }
  };
}

function buildReplyOrForwardRequest({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, contactId}) {
  if (payload.replyAll) {
    return buildReplyAllRequest(payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend);
  }
  if (payload.isForwarded) {
    return buildForwardRequest({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, contactId});
  }
  return buildReplyRequest(payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend);
}

async function uploadAttachmentsAndLogErrors(AllImagesToSend, userEmail, draftId, accessToken, contactId, threadId) {
  if (AllImagesToSend.length === 0) return;
  const uploadResults = await uploadAttachmentsWithConcurrency(AllImagesToSend, userEmail, draftId, accessToken, 3);
  uploadResults.forEach((result, idx) => {
    if (result.status === 'rejected' || result.value?.error) {
      logEmailSending('attachment_upload_error', { contactId, threadId: threadId }, { filename: AllImagesToSend[idx]?.name || AllImagesToSend[idx]?.filename, errorMessage: result.reason?.message || result.value?.error });
    }
  });
}

function buildSendRequest(userEmail, messageId, accessToken) {
  return {
    method: 'POST',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${userEmail}/messages/${messageId}/send`,
    data: { "send": true }
  };
}

async function handleReplyOrForwardEmail({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, AllImagesToSend, contactId, con, activityId}) {
  await prepareMessageId(payload, accessToken);
  const requestConfig = buildReplyOrForwardRequest({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, contactId});
  const response = await axios(requestConfig);
  await uploadAttachmentsAndLogErrors(AllImagesToSend, payload.from, response.data.id, accessToken, contactId, threadId);
  await axios(buildSendRequest(payload.from, response.data.id, accessToken));
  await updateEmailActivityWithConversationData(con, activityId, response.data.conversationId, response.data.id);
}

function parseAttachmentKeys(attachmentKeys, contactId) {
  if (typeof attachmentKeys === 'string') {
    try {
      const cleanString = attachmentKeys.replace(/(?:^\[)|(?:\]$)/g, '');
      return cleanString.split(',').map(key => key.trim());
    } catch (parseError) {
      logEmailSending('parse_attachmentKeys_warning', { contactId }, { errorMessage: parseError.message });
      return [];
    }
  }
  return Array.isArray(attachmentKeys) ? attachmentKeys : [];
}

async function checkAttachmentExists(bucket, key) {
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (error) {
    console.error('Error in checkAttachmentExists:', { error, bucket, key });
    return false;
  }
}

async function copyAttachmentsToConversation(payload, conversationId, contactId) {
  if (!payload.attachmentKeys) return;
  const attachmentKeysArray = parseAttachmentKeys(payload.attachmentKeys, contactId);
  if (attachmentKeysArray.length === 0) return;
  
  for (const attachmentKey of attachmentKeysArray) {
    try {
      const newKeyPath = `${payload.userId}/${conversationId}/${attachmentKey}`;
      const existsInNewLocation = await checkAttachmentExists(process.env.EmailBucketV2, newKeyPath);
      if (existsInNewLocation) continue;
      
      const existsInOldLocation = await checkAttachmentExists(process.env.EmailBucketV2, attachmentKey);
      if (!existsInOldLocation) {
        logEmailSending('original_attachment_not_found_warning', { contactId }, { attachmentKey });
        continue;
      }
      await copyAttachmentToNewKey(attachmentKey, payload.userId, conversationId, attachmentKey);
    } catch (error) {
      logEmailSending('process_attachment_error', { contactId }, { attachmentKey, errorMessage: error.message });
    }
  }
}

function buildNewMessageRequest(payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend) {
  return {
    method: 'POST',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${payload.from}/messages`,
    data: {
      "subject": payload.subject,
      "body": {
        "contentType": "HTML",
        "content": `${finalBody}<div class="omnithread-${threadId}-end"></div>`
      },
      "toRecipients": toAddressesSend,
      "ccRecipients": ccAddressesSend,
      "bccRecipients": bccAddressesSend
    }
  };
}

async function handleNewEmail({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, AllImagesToSend, contactId, con, activityId}) {
  try {
    const createRequest = buildNewMessageRequest(payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend);
    const createResponse = await axios(createRequest);
    await uploadAttachmentsAndLogErrors(AllImagesToSend, payload.from, createResponse.data.id, accessToken, contactId, threadId);
    await axios(buildSendRequest(payload.from, createResponse.data.id, accessToken));
    await copyAttachmentsToConversation(payload, createResponse.data.conversationId, contactId);
    await updateEmailActivityWithConversationData(con, activityId, createResponse.data.conversationId, createResponse.data.id);
  } catch (err) {
    logEmailSending('send_email_error', { contactId }, { errorMessage: err.message });
  }
}

async function prepareAttachments(payload) {
  if (!payload.attachmentKeys) return [];
  const attachments = await getAttachments(payload.attachmentKeys, payload.userId, payload.conversationId);
  return attachments.map(item => ({
    "@odata.type": "#microsoft.graph.fileAttachment",
    "name": item.filename,
    "contentBytes": item.content
  }));
}

async function fetchAgentSignature(con, agentName) {
  const query = "SELECT u.UserName, u.UserId, us.EmailSignature FROM Users u LEFT JOIN User_Setting us ON u.UserId = us.UserId WHERE u.UserName=?";
  const records = await rds.getRecordFromRDS(con, query, [agentName]);
  return records.length ? (records[0]?.EmailSignature || '') : '';
}

async function prepareEmailBody(payload, signatureBody) {
  let finalBody = payload.bodyText;
  let allAttachments = [];
  if (payload.signature) {
    const { finalBody: processedBody, SignatureImages } = await processSignatureImages(payload.bodyText, signatureBody);
    finalBody = processedBody;
    allAttachments.push(...SignatureImages);
  }
  return { finalBody, signatureAttachments: allAttachments };
}

async function insertCallDetailRecord(con, payload, contactId, timeNow, userId, fromEmail, threadId) {
  const query = "INSERT INTO Call_Detail(ContactId, ContactAddress,Channel,Attributes,InitiationTimestamp,DisconnectTimestamp,InitiationMethod, ConnectedToAgentTimestamp, InstanceARN, UserId, DNIS, ThreadId, ACW) values (?,?,?,?,?,?,?,?,?,?,?,?,?)";
  const fields = [contactId, payload.toAddresses.join(','), 'EMAIL', JSON.stringify(payload), timeNow, timeNow, 'OUTBOUND', timeNow, '1234567890', userId, fromEmail, threadId, 0];
  await rds.getRecordFromRDS(con, query, fields);
}

const handleSendEmailOutlook = async (accessToken, payload, con, timezone, timeNow, contactId) => {
  try {
    const { toAddressesSend, ccAddressesSend, bccAddressesSend } = transformEmailAddresses(payload.toAddresses, payload.ccAddresses, payload.bccAddresses);
    const processedAttachment = await prepareAttachments(payload);
    const signatureBody = await fetchAgentSignature(con, payload.agentName);
    const fetchAgentRecord = await rds.getRecordFromRDS(con, "SELECT u.UserName, u.UserId, us.EmailSignature FROM Users u LEFT JOIN User_Setting us ON u.UserId = us.UserId WHERE u.UserName=?", [payload.agentName]);
    
    const fromEmail = payload.from;
    const subject = RemoveFwdReplyFromSuject(payload.subject);
    const toEmail = extractEmailAddress(payload.toAddresses[0]) || payload.toAddresses[0];
    const messageText = payload.bodyText;
    const dbHtmlBody = payload.signature ? `${payload.bodyText}${signatureBody}` : `${payload.bodyText}`;
    const { threadId, activityId } = await manageEmailThread({ payload, con, fromEmail, toEmail, subject, timeNow, dbHtmlBody, messageText, timezone, contactId });
    
    await insertCallDetailRecord(con, payload, contactId, timeNow, fetchAgentRecord[0]?.UserId, fromEmail, threadId);
    payload.toAddresses = normalizeEmailAddresses(payload.toAddresses);
    
    const { finalBody, signatureAttachments } = await prepareEmailBody(payload, signatureBody);
    const AllImagesToSend = [...signatureAttachments, ...processedAttachment];
    
    if (isReplyOrForwardEmail(payload)) {
      await handleReplyOrForwardEmail({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, AllImagesToSend, contactId, con, activityId});
    } else {
      await handleNewEmail({payload, accessToken, finalBody, threadId, toAddressesSend, ccAddressesSend, bccAddressesSend, AllImagesToSend, contactId, con, activityId});
    }
  } catch (err) {
    logEmailSending('outlook_send_error', { contactId }, { errorMessage: err.message, errorCode: err.response?.data?.error?.code });
  }
}

const handleOutlookSendEmail = async (payload, credentials, con, timezone, timeNow, contactId) => {
  try {
    let accessToken = '';
    let decryptSecret = await decryptAES(credentials.ClientSecret, 'CL-sC-admin-cognito-admin')
  credentials.ClientSecret = decryptSecret;
  const data = qs.stringify({
    'client_id': credentials.ClientId,
    'client_secret': credentials.ClientSecret,
    'grant_type': 'client_credentials',
    'scope': 'https://graph.microsoft.com/.default'
  })
  const options = {
    method: 'POST',
    url: `https://login.microsoftonline.com/${credentials.TenantId}/oauth2/v2.0/token`,
    data: data
  };

  await axios(options).then(async res => {
    try {
      accessToken = res.data.access_token;
    } catch (err) {
      logEmailSending('token_parse_error', { contactId }, { errorMessage: err.message });
    }
  });
    await handleSendEmailOutlook(accessToken, payload, con, timezone, timeNow, contactId)
  } catch (error) {
    console.error('Error in handleOutlookSendEmail:', { error: error.message, contactId });
    throw error;
  }
}
async function filterRecipientAddresses(payload, organizationEmails) {
  try {
    const testOnBehalf = payload.onBehalfOf?.trim() ?? null;
    if (payload.from.trim() === testOnBehalf) {
      payload.onBehalfOf = null;
    }
    const excludeList = [testOnBehalf, payload.from.trim()];
    payload.toAddresses = payload.toAddresses.filter(item => !excludeList.includes(item)).filter((value) => !organizationEmails.includes(value));
    payload.ccAddresses = payload.ccAddresses.filter(item => !excludeList.includes(item)).filter((value) => !organizationEmails.includes(value));
    payload.bccAddresses = payload.bccAddresses.filter(item => !excludeList.includes(item)).filter((value) => !organizationEmails.includes(value));
  } catch (error) {
    console.error('Error in filterRecipientAddresses:', { error: error.message, payload, organizationEmails });
    throw error;
  }
}

function createSmtpTransport(credentials) {
  return nodemailer.createTransport({
    host: credentials.SmtpHostName,
    port: credentials.SmtpPort,
    tls: true,
    auth: {
      user: credentials.UserName,
      pass: credentials.EmailPassword,
    },
  });
}

function extractSmtpSignatureBody(agentRecordCache) {
  return agentRecordCache.length ? (agentRecordCache[0]?.EmailSignature || '') : '';
}

function processSmtpSignatureImage(pattern, finalBody, filename) {
  const imageLink = finalBody.split(pattern)[1].split('>')[0];
  const imageData = { filename, href: `data:${imageLink}`, cid: filename };
  const updatedBody = finalBody.replace(`data:${imageLink}`, `cid:${filename}"`);
  return { imageData, updatedBody };
}

function processSmtpSignatureImages(bodyText, signatureBody) {
  let finalBody = `<div>${bodyText}${signatureBody}</div>`;
  const SignatureImages = [];
  
  if (finalBody.split('src').length <= 1) {
    return { finalBody, SignatureImages };
  }
  
  const lengthImages = finalBody.split('src').length - 1;
  for (let i = 0; i < lengthImages; i++) {
    const filename = `${Date.now()}${i}-image.png`;
    if (finalBody.includes('src="data:')) {
      const { imageData, updatedBody } = processSmtpSignatureImage('src="data:', finalBody, filename);
      SignatureImages.push(imageData);
      finalBody = updatedBody;
    } else if (finalBody.includes("src='data:")) {
      const { imageData, updatedBody } = processSmtpSignatureImage("src='data:", finalBody, filename);
      SignatureImages.push(imageData);
      finalBody = updatedBody;
    }
  }
  return { finalBody, SignatureImages };
}

function prepareSmtpEmailBody(payload, signatureBody) {
  if (!payload.signature) {
    return { finalBody: payload.bodyText, signatureImages: [] };
  }
  const { finalBody, SignatureImages } = processSmtpSignatureImages(payload.bodyText, signatureBody);
  return { finalBody, signatureImages: SignatureImages };
}

function buildSmtpMailOptions(payload, cleanToAddress, finalBody, allAttachments) {
  return {
    from: payload.from,
    to: cleanToAddress,
    subject: payload.subject,
    bcc: payload.bccAddresses,
    cc: payload.cc,
    text: finalBody,
    html: finalBody,
    attachments: allAttachments,
  };
}

async function sendSmtpEmailToRecipient(recipientContext) {
  const { toAddress, payload, con, timeNow, timezone, contactId, signatureBody, agentRecordCache, processedAttachment, transport } = recipientContext;
  
  const fromEmail = payload.from;
  const subject = RemoveFwdReplyFromSuject(payload.subject);
  const toEmail = extractEmailAddress(toAddress) || toAddress;
  const messageText = payload.bodyText;
  const dbHtmlBody = `${payload.bodyText}${signatureBody}`;
  
  const { threadId } = await manageEmailThread({ payload, con, fromEmail, toEmail, subject, timeNow, dbHtmlBody, messageText, timezone, contactId });
  await insertCallDetailRecord(con, payload, contactId, timeNow, agentRecordCache[0]?.UserId, fromEmail, threadId);
  
  const cleanToAddress = extractEmailAddress(toAddress) || toAddress;
  const { finalBody, signatureImages } = prepareSmtpEmailBody(payload, signatureBody);
  const allAttachments = [...signatureImages, ...processedAttachment];
  
  const mailOptions = buildSmtpMailOptions(payload, cleanToAddress, finalBody, allAttachments);
  await transport.sendMail(mailOptions);
}

async function processSmtpEmail(smtpContext) {
  try {
    const { payload, credentials, con, timezone, timeNow, contactId, agentRecordCache, processedAttachment } = smtpContext;
    const transport = createSmtpTransport(credentials);
    const signatureBody = extractSmtpSignatureBody(agentRecordCache);

    for (const toAddress of payload.toAddresses) {
      await sendSmtpEmailToRecipient({ toAddress, payload, con, timeNow, timezone, contactId, signatureBody, agentRecordCache, processedAttachment, transport });
    }
  } catch (error) {
    console.error('Error in processSmtpEmail:', { error: error.message, smtpContext });
    throw error;
  }
}

async function finalizeEmailThread(payload, con) {
  try {
    if (payload.isComplete && payload.threadId) {
      await rds.getRecordFromRDS(con, "UPDATE Email_Thread set isActive=0 where ThreadId=" + payload.threadId, []);
    }
  } catch (error) {
    console.error('Error in finalizeEmailThread:', { error: error.message, threadId: payload?.threadId });
    throw error;
  }
}

const DumpIntoEmailActivity = async (threadId, con, payload, dbHtmlBody, messageText, timezone, contactId) => {
  try {
    let timeNow = await rds.formatTimezone(timezone, new Date());
    const attachmentLength = payload.attachmentKeys?.length;
  const attachmentKeysForDB = JSON.stringify(payload.attachmentKeys);
  let { toAddresses, ccAddresses } = payload;

  ccAddresses = normalizeEmailAddresses(ccAddresses);
  toAddresses = normalizeEmailAddresses(toAddresses);
  payload.cc = ccAddresses;
  payload.to = toAddresses;
  let attt = JSON.parse(JSON.stringify(payload));
  attt.bodyText = undefined;
  let Attributes = attt;
  Attributes.conversationId = payload.conversationId;
  Attributes.from = payload.onBehalfOf ? payload.onBehalfOf : Attributes.from;
  if (payload.onBehalfOf && payload.isComplete && payload.threadId) {
    dbHtmlBody = `${dbHtmlBody}<div class="omniOnBehalfThread-${payload.threadId}"></div>`
  }
  messageText = messageText.replace(/<br>/gi, '');
  const activitySql = `INSERT INTO Email_Activity (ThreadId,ActivityTime,Type,TEXT,MessageText,MessageId,HaveAttachments,Channel,Attributes,InitiationMethod,AttachmentsUrl,Status,AgentName,OutlookMessageID,ContactId,SendType) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
  const activityField = [threadId, timeNow, 'agent', dbHtmlBody, messageText, payload.messageId, attachmentLength, 'Email', JSON.stringify(Attributes), 'OUTBOUND', attachmentKeysForDB, 'InProgress', payload.agentName, payload.messageId, contactId, payload.SendType];
    const activityResult = await rds.getRecordFromRDS(con, activitySql, activityField);
    return activityResult;
  } catch (error) {
    console.error('Error in DumpIntoEmailActivity:', { error: error.message, threadId, contactId });
    throw error;
  }
}
function parseEventPayload(event) {
  try {
    return event.body ? JSON.parse(event.body) : JSON.parse(event.Records[0].body);
  } catch (error) {
    logEmailSending('payload_parse_error', {}, { errorMessage: error.message });
    return { statusCode: 400, message: 'Invalid JSON payload', details: error.message };
  }
}

function validateAndReturnError(payload) {
  const validation = validatePayload(payload);
  if (!validation.isValid) {
    logEmailSending('invalid_payload', { userId: payload?.userId }, { errors: validation.errors });
    return { statusCode: 400, message: 'Payload validation failed', details: validation.errors };
  }
  return null;
}

async function fetchOrganizationEmails(con) {
  const sql_query = `SELECT UserName FROM Organization_Email WHERE ServiceProvider IS NOT NULL`;
  const result = await rds.getRecordFromRDS(con, sql_query, []);
  return result?.map(item => item.UserName) || [];
}

function hasRecipients(payload) {
  return payload.toAddresses.length || payload.ccAddresses.length || payload.bccAddresses.length;
}

async function fetchAgentRecordIfNeeded(con, agentName, agentRecordCache) {
  if (agentRecordCache) return agentRecordCache;
  const query = "SELECT u.UserName, u.UserId, us.EmailSignature FROM Users u LEFT JOIN User_Setting us ON u.UserId = us.UserId WHERE u.UserName=?";
  return await rds.getRecordFromRDS(con, query, [agentName]);
}

async function prepareSmtpAttachments(payload) {
  if (!payload.attachmentKeys) return [];
  return await getAttachments(payload.attachmentKeys, payload.userId, payload.conversationId);
}

async function processEmailByProvider(credentials, payload, con, timezone, timeNow, contactId, agentRecordCacheRef) {
  if (credentials.ServiceProvider === 'Outlook') {
    await handleOutlookSendEmail(payload, credentials, con, timezone, timeNow, contactId);
    return agentRecordCacheRef.cache;
  }
  
  const processedAttachment = await prepareSmtpAttachments(payload);
  const agentRecordCache = await fetchAgentRecordIfNeeded(con, payload.agentName, agentRecordCacheRef.cache);
  agentRecordCacheRef.cache = agentRecordCache;
  await processSmtpEmail({ payload, credentials, con, timezone, timeNow, contactId, agentRecordCache, processedAttachment });
  return agentRecordCache;
}

async function sendEmailsToAllProviders(customerCredentials, payload, con, timezone, timeNow, contactId) {
  const agentRecordCacheRef = { cache: null };
  for (const credentials of customerCredentials) {
    await processEmailByProvider(credentials, payload, con, timezone, timeNow, contactId, agentRecordCacheRef);
  }
}

function buildSuccessResponse() {
  const resp = rds.response;
  resp.statusCode = 200;
  resp.body = JSON.stringify({ message: 'processed successfully' });
  return resp;
}

function buildErrorResponse(err) {
  const resp = rds.response;
  resp.statusCode = err.statusCode || 500;
  resp.body = JSON.stringify(err);
  return resp;
}

exports.handler = async (event, context, callback) => {
  try {
    const contactId = Date.now();
    const payload = parseEventPayload(event);
    
    const validationError = validateAndReturnError(payload);
    if (validationError) {
      return callback(null, { statusCode: validationError.statusCode, body: JSON.stringify({ error: validationError.message, details: validationError.details }) });
    }
    
    const con = await rds.createConnectionwithDB(payload.userId, false);
    const organizationEmails = await fetchOrganizationEmails(con);
    const timezone = await rds.getTimezone(con);
    const timeNow = await rds.formatTimezone(timezone, new Date());
    
    await filterRecipientAddresses(payload, organizationEmails);
    payload.from = extractEmailAddress(payload.from) || payload.from;
    
    const customerCredentials = await getCustomerCredentials(payload);
    
    if (hasRecipients(payload)) {
      await sendEmailsToAllProviders(customerCredentials, payload, con, timezone, timeNow, contactId);
      await finalizeEmailThread(payload, con);
    }
    
    await rds.endConnection(con);
    callback(null, buildSuccessResponse());
  } catch (err) {
    logEmailSending('handler_error', {}, { errorMessage: err.message, stack: err.stack });
    callback(null, buildErrorResponse(err));
  }
}
