const { S3Client, HeadObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const CryptoJS = require('rds/node_modules/crypto-js');
const qs = require('rds/node_modules/qs');
const rds = require("rds");
const s3Client = new S3Client();
const URL_EXPIRATION_SECONDS = 172800; // 48 hours

exports.handler = async (event, context, callback) => {
  let conDB;
  try {
    console.log({ event });
    const conversationId = event.queryStringParameters.conversationId;
    const email = event.queryStringParameters.email;
    const userId = event.headers.userid;
    const customerId = rds.decrypt(userId);
    conDB = await rds.createConnectionwithDB(userId, true);
    const [emailCredentials, attachments] = await Promise.all([
      getEmailCredentials(conDB, email),
      getAttachments(conDB, conversationId)
    ]);
    await rds.endConnection(conDB);

    // Extract attachment names from DB records
    const attachmentNames = extractAttachmentNames(attachments);
    
    // Get email conversation (metadata is embedded inside this function)
    const conversation = await getEmailConversation(emailCredentials, conversationId, email, attachmentNames, customerId);

    // Get attachment sizes from S3
    const attachmentsWithSizes = await getAttachmentSizesFromS3(attachmentNames, customerId, conversationId);

    // Filter out inline attachments from response
    const nonInlineAttachments = attachmentsWithSizes.filter(att => !att.inline);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Email conversation fetched successfully.",
      {
        messages: conversation,
        attachments: nonInlineAttachments
      }
    );
  } catch (err) {
    console.log("Error while getting email conversation", { err, event });
    if (conDB) {
      await rds.endConnection(conDB);
    }
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};

const getEmailCredentials = async (conDB, email) => {
  try {
    const credentialsSQL = `SELECT * from Organization_Email where UserName = ?;`;
    const result = await rds.getRecordFromRDS(conDB, credentialsSQL, [email]);
    return result;
  } catch (error) {
    console.log("Error while getting email credentials", { error });
    throw error;
  }
}

const getAttachments = async (conDB, conversationId) => {
  try {
    const threadsSQL = `SELECT distinct(ThreadId) FROM Email_Activity 
    WHERE Attributes LIKE '%"conversationId":"${conversationId}"%';`;
    let threadIds = await rds.getRecordFromRDS(conDB, threadsSQL, []);
    threadIds = threadIds.length > 0 ? threadIds.map(item => item.ThreadId) : [];
    if (threadIds.length === 0) {
      return [];
    }
    const attachmentsSQL = `SELECT AttachmentsUrl, InlineAttachmentKeys FROM Email_Activity WHERE ThreadId IN (${threadIds.join(",")});`;
    const attachments = await rds.getRecordFromRDS(conDB, attachmentsSQL, []);
    return attachments;
  } catch (error) {
    console.log("Error while getting attachments", { error });
    throw error;
  }
};

/**
 * Parses attachment keys from DB - handles both new JSON format and legacy format
 */
const parseJsonLikeString = (str) => {
  if (!str || str === "[]") return [];
  if (!str.startsWith('[') || !str.endsWith(']')) return [];
  
  try {
    // Try parsing as JSON array first (new format: ["key1","key2"])
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) {
      return parsed.filter(filename => filename);
    }
  } catch (e) {
    // Not valid JSON, handle as legacy format
  }
  
  // Legacy format: [key1,key2] - use regex for comma splitting
  const trimmed = str.slice(1, -1);
  if (!trimmed) return [];
  return trimmed.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(filename => filename.trim()).filter(filename => filename);
};

/**
 * Extracts file extension from filename
 */
const getFileExtension = (filename) => {
  const parts = filename.split('.');
  return parts.length > 1 ? parts.pop().toLowerCase() : 'unknown';
};

/**
 * Creates attachment object from filename
 */
const createAttachmentObject = (filename, isInline) => {
  return {
    name: filename,
    contentType: getFileExtension(filename),
    inline: isInline
  };
};

/**
 * Processes attachment string and returns attachment objects
 */
const processAttachmentString = (attachmentString, isInline) => {
  const filenames = parseJsonLikeString(attachmentString);
  return filenames.map(filename => createAttachmentObject(filename, isInline));
};

/**
 * Removes duplicate attachments based on name
 */
const removeDuplicateAttachments = (attachments) => {
  return attachments.filter((attachment, index, self) =>
    index === self.findIndex(a => a.name === attachment.name)
  );
};

/**
 * Extract attachment names from DB records
 */
const extractAttachmentNames = (attachments) => {
  try {
    if (!attachments || attachments.length === 0) return [];
    
    const allAttachments = [];
    
    attachments.forEach(attachmentData => {
      const regularAttachments = processAttachmentString(attachmentData.AttachmentsUrl, false);
      const inlineAttachments = processAttachmentString(attachmentData.InlineAttachmentKeys, true);
      allAttachments.push(...regularAttachments, ...inlineAttachments);
    });
    
    return removeDuplicateAttachments(allAttachments);
  } catch (error) {
    console.log('Error extracting attachment names:', error);
    return [];
  }
};

// Get attachment sizes from S3 with updated key lookup mechanism
const getAttachmentSizesFromS3 = async (attachments, customerId, conversationId) => {
  try {
    if (!attachments || attachments.length === 0) return [];

    const attachmentsWithSizes = await Promise.all(
      attachments.map(async (attachment) => {
        try {
          const size = await getS3ObjectSize(attachment.name, customerId, conversationId);
          return {
            ...attachment,
            size: size
          };
        } catch (error) {
          console.log(`Error getting size for attachment ${attachment.name}:`, error.message);
          return {
            ...attachment,
            size: null
          };
        }
      })
    );

    return attachmentsWithSizes;
  } catch (error) {
    console.log('Error getting attachment sizes from S3:', error);
    return attachments.map(attachment => ({
      ...attachment,
      size: null
    })); // Return original attachments without sizes if error
  }
}

// Get S3 object size with fallback key lookup mechanism
const getS3ObjectSize = async (filename, customerId, conversationId) => {
  try {
    let objectSize = null;

    // Try only two key patterns in order of preference
    const keyPatterns = [];

    if (customerId && conversationId) {
      // Primary key: ${customerId}/${conversationId}/${filename}
      keyPatterns.push(`${customerId}/${conversationId}/${filename}`);
    }

    // Legacy key: filename only
    keyPatterns.push(filename);

    // Try each key pattern until we find the object
    for (const key of keyPatterns) {
      try {
        const headCommand = new HeadObjectCommand({
          Bucket: process.env.EmailBucketV2,
          Key: key
        });

        const headResult = await s3Client.send(headCommand);
        objectSize = headResult.ContentLength;
        console.log(`Found attachment at key: ${key}, size: ${objectSize} bytes`);
        break;
      } catch (headError) {
        console.log(`Key not found: ${key}, S3Message : ${headError.message}`);
        continue;
      }
    }

    if (objectSize === null) {
      console.log(`Attachment ${filename} not found in S3 with any key pattern`);
      return null;
    }

    return objectSize;
  } catch (error) {
    console.log(`Error getting S3 object size for ${filename}:`, error.message);
    return null;
  }
}

/**
 * Format sentDateTime to Outlook-style string
 */
const formatDateTime = (isoString) => {
  try {
    const date = new Date(isoString);
    const options = { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit',
      hour12: true
    };
    return date.toLocaleString('en-US', options);
  } catch (error) {
    console.log('Error formatting date time:', error);
    return isoString;
  }
};

/**
 * Format email recipients for display (Outlook style)
 */
const formatRecipients = (recipients) => {
  if (!recipients || recipients.length === 0) return '';
  
  return recipients.map(recipient => {
    const email = recipient.emailAddress || recipient;
    const name = email.name || '';
    const address = email.address || '';
    
    if (name && address) {
      return `${name} &lt;${address}&gt;`;
    } else if (address) {
      return `&lt;${address}&gt;`;
    }
    return name || address || 'Unknown';
  }).join(', ');
};

function embedMetadataToMessageHtml(message) {
  try {
    if (!message.body) {
      message.body = { contentType: "html", content: "" };
    }

    const subject = message.subject || 'No Subject';
    const fromFormatted = formatRecipients([message.from]);
    const toFormatted = formatRecipients(message.to || message.toRecipients);
    const ccRecipients = message.cc || message.ccRecipients;
    const sentFormatted = formatDateTime(message.sentDateTime);

    // Build Outlook-style metadata
    let metadataParts = [
      `<b>From:</b> ${fromFormatted}<br>`,
      `<b>Sent:</b> ${sentFormatted}<br>`,
      `<b>To:</b> ${toFormatted}<br>`
    ];

    if (ccRecipients && ccRecipients.length > 0) {
      const ccFormatted = formatRecipients(ccRecipients);
      metadataParts.push(`<b>CC:</b> ${ccFormatted}<br>`);
    }

    metadataParts.push(`<b>Subject:</b> ${subject}`);

    const metadataHtml = `<hr tabindex="-1" style="display:inline-block; width:98%"><div id="divRplyFwdMsg" dir="ltr"><font face="Calibri, sans-serif" color="#000000" style="font-size:11pt">${metadataParts.join('')}</font> <div>&nbsp;</div></div>`;

    let content = (message.body.content || '').trim();
    content = content.replace(/(\r\n|\n|\r)/g, "");

    if (content) {
      const bodyTagRegex = /<body([^>]*)>/i;
      const bodyMatch = content.match(bodyTagRegex);
      
      if (bodyMatch) {
        const insertionPoint = bodyMatch.index + bodyMatch[0].length;
        content = content.slice(0, insertionPoint) + metadataHtml + content.slice(insertionPoint);
      } else {
        content = metadataHtml + content;
      }
    } else {
      content = `<!doctype html><html><head><meta charset="utf-8"></head><body>${metadataHtml}</body></html>`;
    }

    // Remove the first <hr> tag from the content
    content = content.replace(/<hr[^>]*>/i, '');

    message.body.content = content;
    message.body.contentType = 'html';

    return message;
  } catch (error) {
    console.log('Error embedding metadata to message HTML:', error);
    return message;
  }
}

/**
 * Extracts contentId from inline attachment filename
 * Format: Outlook-Attachment-${contentId}.${fileExtension}
 */
const extractContentIdFromFilename = (filename) => {
  const match = filename.match(/^Outlook-Attachment-(.+)\.([^.]+)$/);
  return match ? match[1] : null;
};

/**
 * Generates signed URLs for inline attachments and creates contentId → URL mapping
 */
const generateInlineAttachmentUrls = async (inlineAttachments, customerId, conversationId) => {
  const contentIdToUrlMap = {};
  
  for (const attachment of inlineAttachments) {
    try {
      const contentId = extractContentIdFromFilename(attachment.name);
      if (!contentId) continue;
      
      const signedUrl = await getSignedUrlForAttachment(attachment.name, customerId, conversationId);
      if (signedUrl) {
        contentIdToUrlMap[contentId] = signedUrl;
      }
    } catch (error) {
      console.log(`Error generating signed URL for ${attachment.name}:`, error.message);
    }
  }
  
  return contentIdToUrlMap;
};

/**
 * Gets signed URL for an attachment from S3
 */
const getSignedUrlForAttachment = async (filename, customerId, conversationId) => {
  const keyPatterns = [];
  
  if (customerId && conversationId) {
    keyPatterns.push(`${customerId}/${conversationId}/${filename}`);
  }
  keyPatterns.push(filename);
  
  for (const key of keyPatterns) {
    try {
      const headCommand = new HeadObjectCommand({
        Bucket: process.env.EmailBucketV2,
        Key: key
      });
      await s3Client.send(headCommand);
      
      const getCommand = new GetObjectCommand({
        Bucket: process.env.EmailBucketV2,
        Key: key
      });
      return await getSignedUrl(s3Client, getCommand, { expiresIn: URL_EXPIRATION_SECONDS });
    } catch (error) {
      if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
        continue;
      }
      throw error;
    }
  }
  
  return null;
};

/**
 * Replaces cid: references in HTML with signed URLs
 */
const replaceInlineImageCids = (htmlContent, contentIdToUrlMap) => {
  if (!htmlContent || !contentIdToUrlMap || Object.keys(contentIdToUrlMap).length === 0) {
    return htmlContent;
  }
  
  let updatedHtml = htmlContent;
  
  for (const [contentId, signedUrl] of Object.entries(contentIdToUrlMap)) {
    const cidPattern = new RegExp(`cid:${contentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    updatedHtml = updatedHtml.replace(cidPattern, signedUrl);
  }
  
  return updatedHtml;
};

const getEmailConversation = async (emailCredentials, conversationId, toEmail, attachmentNames, customerId) => {
  try {
    const accessToken = await getAccessToken(emailCredentials[0]);

    const options = {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      url: `https://graph.microsoft.com/v1.0/users/${toEmail}/messages?$filter=conversationId eq '${conversationId}'&$select=subject,body,from,toRecipients,ccRecipients,bccRecipients,sentDateTime`
    };

    const response = await axios(options);
    
    // Sort messages by sentDateTime descending and get the latest one
    const messages = response.data.value;
    const latestMessage = messages.sort((a, b) => new Date(b.sentDateTime) - new Date(a.sentDateTime))[0];
    
    // Create a full message object for metadata embedding
    const fullMessage = {
      subject: latestMessage.subject,
      body: latestMessage.body,
      to: latestMessage.toRecipients,
      cc: latestMessage.ccRecipients,
      bcc: latestMessage.bccRecipients,
      from: latestMessage.from,
      sentDateTime: latestMessage.sentDateTime
    };

    // Embed metadata into HTML
    const processedMessage = embedMetadataToMessageHtml(fullMessage);
    
    // Process inline attachments and replace cid: references
    const inlineAttachments = attachmentNames.filter(att => att.inline);
    if (inlineAttachments.length > 0) {
      const contentIdToUrlMap = await generateInlineAttachmentUrls(inlineAttachments, customerId, conversationId);
      processedMessage.body.content = replaceInlineImageCids(processedMessage.body.content, contentIdToUrlMap);
    }
    
    // Return single message in an array with subject and body
    return [{
      subject: processedMessage.subject,
      body: processedMessage.body
    }];
  } catch (error) {
    console.log("Error fetching email conversation:", error);
    throw error;
  }
};

const getAccessToken = async (agentEmailCredentials) => {
  try {
    const credentialKey = 'CL-sC-admin-cognito-admin';
    // TOKEN
    let decryptSecret = await decryptAES(agentEmailCredentials.ClientSecret, credentialKey);
    agentEmailCredentials.ClientSecret = decryptSecret;

    let accessToken = ''; // Retrieve the access token using your preferred authentication method
    const data = qs.stringify({
      'client_id': agentEmailCredentials.ClientId,
      'client_secret': agentEmailCredentials.ClientSecret,
      'grant_type': 'client_credentials',
      'scope': 'https://graph.microsoft.com/.default'
    })
    const options = {
      method: 'POST',
      url: `https://login.microsoftonline.com/${agentEmailCredentials.TenantId}/oauth2/v2.0/token`,
      data: data
    };
    console.log('Data object is', JSON.stringify(options));


    await axios(options).then(async res => {
      let response = JSON.stringify(res.data);
      if (response) {
        let token = JSON.parse(response)
        try {

          console.log('Bearer access token ' + token.access_token);
          accessToken = token.access_token;
        }
        catch (err) {
          console.log({ err })
        }
      }
    });
    return accessToken;
  }
  catch (err) {
    console.log("Error getting access token:", err);
    throw err;
  }
}

let decryptAES = (encryptedBase64, key) => {
  try {
    let aesDecrypt = CryptoJS.AES.decrypt(encryptedBase64, key);
    let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    return CustomerId;
  } catch (error) {
    console.log("Error decrypting AES:", error);
    throw error;
  }
};