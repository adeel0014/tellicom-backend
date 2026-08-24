const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const { S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { Upload } = require("@aws-sdk/lib-storage");
const { extractEmail, logEmailProcessing, safeArrayAccess,
        safeGet, safeSplit, validateEmailPayload } = require('./helpers/emailSafetyHelpers');
const { parseEmailHtmlLibrary, extractCleanEmailBody } = require('./helpers/htmlParser');
const { simpleParser } = require('rds/node_modules/mailparser');
const rds = require("rds");
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const stream = require('stream');
const Imap = require('rds/node_modules/node-imap');
const CryptoJS = require('rds/node_modules/crypto-js');
const { Base64Decode } = require('rds/node_modules/base64-stream');
const qs = require('rds/node_modules/qs');
const quotedPrintable = require('rds/node_modules/quoted-printable');
const sqs = new SQSClient();
const s3 = new S3Client();
const URL_EXPIRATION_SECONDS = 604800;

// Module-level cache for SaaS-scoped email customers
let cachedEmailCustomers = null;
let cacheTimestamp = null;
const CACHE_TTL_MS = 10 * 60 * 1000;

let decryptAES = (encryptedBase64, key) => {
  logEmailProcessing('decryption_attempt', {}, { hasEncryptedData: !!encryptedBase64 });
  let aesDecrypt = CryptoJS.AES.decrypt(encryptedBase64, key);
  let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
  logEmailProcessing('decryption_complete', {}, { customerId: CustomerId });
  return CustomerId;
};
// upload attachment stream to s3 Bucket
const uploadStream = ({ Bucket, Key }) => {
  const pass = new stream.PassThrough();
  const upload = new Upload({
    client: s3,
    params: {
      Bucket,
      Key,
      Body: pass,
    },
  });
  return {
    writeStream: pass,
    promise: upload.done(),
  };
}


// Convert Text to uppercase
function toUpper(thing) { return thing?.toUpperCase ? thing.toUpperCase() : thing; }

// Process s3 files stream

function buildAttMessageFunction(attachment, filename) {
  const encoding = attachment.encoding;

  return function (msg, seqno) {
    msg.on('body', function (stream, info) {
      //Create a write stream so that we can stream the attachment to file;

      const { writeStream, promise } = uploadStream({ Bucket: process.env.EmailBucketV2, Key: filename });



      //stream.pipe(writeStream); this would write base64 data to the file.
      //so we decode during streaming using 
      if (toUpper(encoding) === 'BASE64') {
        //the stream is base64 encoded, so here the stream is decode on the fly and piped to the write stream (file)

        stream.pipe(new Base64Decode()).pipe(writeStream);
        promise.then(() => {
          logEmailProcessing('attachment_upload_success', {}, { filename, encoding: 'BASE64' });
        }).catch((err) => {
          logEmailProcessing('attachment_upload_error', {}, { errorType: 'upload_failed', filename, errorMessage: err?.message });
        });
      }
      else {
        //here we have none or some other decoding streamed directly to the file which renders it useless probably
        stream.pipe(writeStream);
        promise.then(() => {
          logEmailProcessing('attachment_upload_success', {}, { filename, encoding: encoding || 'none' });
        }).catch((err) => {
          logEmailProcessing('attachment_upload_error', {}, { errorType: 'upload_failed', filename, errorMessage: err?.message });
        });
      }
    });
    msg.once('end', function () {
      logEmailProcessing('attachment_processing_complete', {}, { filename });
    });
  };
}

//RFC-compliant quoted-printable decoder with robust fallback
const cleanHtml = (html) => {
  try {
    if (!html || typeof html !== 'string') {
      console.warn('Warning: cleanHtml received invalid HTML input:', html);
      return '';
    }

    // Decode quoted-printable encoding
    let decoded = quotedPrintable.decode(html);

    // Minimal post-cleanup only:
    decoded = decoded.replace(/\r\n/g, ''); // remove soft line breaks
    decoded = decoded.replace(/=20$/gm, ''); // remove trailing spaces

    return decoded;
  } catch (err) {
    console.error('cleanHtml decode error:', { error: err.message, htmlLength: html?.length });
    // Fallback: return original string on decode failure
    return html || '';
  }
};

const completeEmailHtmlProcessForOutlook = (body) => {
  try {
    if (!body || typeof body !== 'string') {
      console.warn('Invalid body in completeEmailHtmlProcessForOutlook:', body);
      return '';
    }
    return body;
  } catch (err) {
    console.error('Error in completeEmailHtmlProcessForOutlook:', err);
    return body || '';
  }
}

const getEmailMessageText = (body) => {
  try {
    if (!body || typeof body !== 'string') {
      return '';
    }
    return extractCleanEmailBody(body);
  } catch (err) {
    console.error('Error extracting email message text:', err);
    return '';
  }
}

/**
 * Process email HTML using library-based parser for Gmail IMAP provider
 * Uses cheerio for robust parsing regardless of sender's email provider
 * @param {string} email - Raw HTML email content
 * @param {object} messageDetails - Email metadata
 * @param {Array} AllEmails - Array to push processed emails
 * @param {number} index - Email index
 * @param {Array} inlneattachments - Inline image attachments
 * @param {string} emailWithBigSignature - Fallback HTML
 * @param {string} serviceProvider - Configured service provider (Gmail/Outlook)
 */
const processEmailHtml = async (email, messageDetails, AllEmails, index, inlneattachments, emailWithBigSignature, serviceProvider = null) => {
  try {
    logEmailProcessing('email_html_processing_start', { messageIndex: index }, {
      htmlLength: email?.length,
      configuredProvider: serviceProvider
    });

    // Extract metadata
    const subject = safeGet(messageDetails, `${index}.subject.0`, '');
    const fromEmail = safeGet(messageDetails, `${index}.from.0`, '');
    const inlineImages = inlneattachments[index] || [];

    // NEW: Use library-based parser for Gmail IMAP provider (regardless of sender)
    // This applies to ALL emails received via Gmail IMAP, whether sent from Gmail, Yahoo, Outlook, etc.
    if (serviceProvider === 'Gmail' || (!serviceProvider && fromEmail && (fromEmail.toLowerCase().includes('gmail.com') || fromEmail.toLowerCase().includes('googlemail.com')))) {
      logEmailProcessing('library_parser_selected', { messageIndex: index }, {
        fromEmail: fromEmail?.substring(0, 40),
        subject: subject?.substring(0, 50),
        inlineImageCount: inlineImages.length,
        configuredProvider: serviceProvider || 'Gmail (detected)'
      });

      try {
        const cleanedBody = await parseEmailHtmlLibrary(email, subject, inlineImages);

        AllEmails.push({ body: cleanedBody });

        logEmailProcessing('library_parser_success', { messageIndex: index }, {
          bodyLength: cleanedBody?.length,
          subject: subject?.substring(0, 50),
          configuredProvider: serviceProvider || 'Gmail'
        });

        return; // Done - skip old parser

      } catch (libraryParseError) {
        logEmailProcessing('library_parser_error', { messageIndex: index }, {
          errorMessage: libraryParseError.message,
          errorStack: libraryParseError.stack,
          fallbackToLegacy: true
        });

        // Fall through to existing parser as fallback
      }
    }
  } catch (err) {
    console.error('Error in processEmailHtml:', err);
    // Push empty body as fallback
    AllEmails.push({ body: '' });
  }
}
// imap email processing
const imapProcessing = async (agentEmailCredentials, dbName) => {
  const imap = createImapConnection(agentEmailCredentials);
  const state = initializeState();

  imap.once('ready', () => onImapReady(imap, state, agentEmailCredentials, dbName));
  imap.once('error', (err) => imap.end());
  imap.once('end', () => onImapEnd(imap, state, agentEmailCredentials, dbName));
  imap.connect();
};

function createImapConnection(credentials) {
  return new Imap({
    host: credentials.ImapHostName,
    port: credentials.ImapPort,
    tls: true,
    user: credentials.UserName,
    password: credentials.EmailPassword
  });
}

function initializeState() {
  return {
    messageDetails: [],
    completeArr: [],
    finalattachments: [],
    inlneattachments: [],
    bodiesHtmls: [],
    AllEmails: []
  };
}

function onImapReady(imap, state, agentEmailCredentials, dbName) {
  imap.openBox('INBOX', false, (err, box) => {
    if (err) return imap.end();

    imap.search(['UNSEEN', ['SINCE', 'May 20, 2010']], (err, results) => {
      if (results.length < 1) {
        logEmailProcessing('imap_no_unseen_messages', {}, { resultCount: 0 });
        imap.end();
        return;
      }

      const fetcher = imap.fetch(results, { bodies: '', struct: true, markSeen: true });

      fetcher.on('message', (msg, seqno) => handleMessage(msg, seqno, imap, state));
      fetcher.once('error', (err) => logEmailProcessing('imap_fetch_error', {}, { errorType: 'fetch_error', errorMessage: err?.message, stack: err?.stack }));
      fetcher.once('end', () => {
        logEmailProcessing('imap_fetch_complete', {}, { messageCount: results.length });
        imap.end();
      });
    });
  });
}

function handleMessage(msg, seqno, imap, state) {
  try {
    let rawEmail = '';

    msg.on('body', (stream, info) => {
      stream.on('data', (chunk) => {
        try {
          rawEmail += chunk.toString('utf8');
        } catch (err) {
          console.error('Error processing message chunk:', err);
        }
      });

      stream.once('end', () => {
        // Stream ended, data collected in rawEmail
      });
    });

    msg.once('attributes', (attrs) => {
      try {
        processMessageAttributes(imap, attrs, state);
      } catch (err) {
        console.error('Error processing message attributes:', err);
      }
    });

    msg.once('end', () => {
      try {
        simpleParser(rawEmail, (err, parsed) => {
          if (err) {
            console.error('Error parsing RFC822 email:', err);
            state.messageDetails.push({});
            state.completeArr.push([]);
            state.bodiesHtmls.push('');
            return;
          }

          // Extract headers for messageDetails
          const headers = {
            from: parsed.from ? [parsed.from.text] : [],
            to: parsed.to ? [parsed.to.text] : [],
            subject: parsed.subject ? [parsed.subject] : [],
            date: parsed.date ? [parsed.date.toISOString()] : [],
            cc: parsed.cc ? [parsed.cc.text] : [],
            bcc: parsed.bcc ? [parsed.bcc.text] : []
          };
          state.messageDetails.push(headers);

          // Store raw HTML for old parser (backward compatibility)
          const htmlContent = parsed.html || parsed.textAsHtml || '';
          state.completeArr.push([htmlContent]);

          // Store parsed HTML for simpleParser fallback
          const bodyToSend = parsed.html ? parsed.html.replace(/\n/g, ' ') : (parsed.textAsHtml || '');
          state.bodiesHtmls.push(bodyToSend);
        });
      } catch (err) {
        console.error('Error in message end handler:', err);
        state.messageDetails.push({});
        state.completeArr.push([]);
        state.bodiesHtmls.push('');
      }
    });
  } catch (err) {
    console.error('Error in handleMessage:', err);
  }
}

function processMessageAttributes(imap, attrs, state) {
  const attachmentInitial = [];
  const inlineInitial = [];
  let attachmentsCounter = 0;
  const supportedFileTypes = ['.jpeg', '.jpg', '.png', '.pdf', '.xlsx', '.csv', '.txt', '.docx', '.doc'];

  attrs = JSON.parse(JSON.stringify(attrs));
  attrs.struct.forEach((data, index) => {
    if (index === 1 && (data[0].type === 'related' || data[0].type === 'mixed')) {
      handleInlineRelated(imap, attrs.uid, data, attachmentInitial, inlineInitial, supportedFileTypes, attachmentsCounter);
    } else if (index >= 2) {
      const attachmentObj = { uid: attrs.uid, data, index, attachmentInitial, inlineInitial, supportedFileTypes, attachmentsCounter };
      handleAttachments(imap, attachmentObj);
    }
  });

  state.finalattachments.push(attachmentInitial);
  state.inlneattachments.push(inlineInitial);
}

function handleInlineRelated(imap, uid, data, attachmentInitial, inlineInitial, supportedFileTypes, attachmentsCounter) {
  data.forEach((item, i) => {
    if (i >= 2) {
      const fileName = item[0].disposition?.params?.filename || '';
      const partID = Number(item[0].partID);
      const f = imap.fetch(uid, { bodies: [partID], struct: true });
      const attachemntName = `${Date.now()}_${fileName.replace(/\s+/g, '')}`;

      // Extract CID from attachment metadata
      const cid = item[0]?.id || item[0]?.params?.['content-id'] || null;

      if (item[0].disposition.type === 'INLINE') {
        // Store attachment with CID metadata
        inlineInitial.push({
          filename: attachemntName,
          cid: cid ? cid.replace(/^</, '').replace(/>$/, '') : null, // Remove angle brackets if present
          originalFilename: fileName
        });
        f.on('message', buildAttMessageFunction(item[0], attachemntName));
      } else if (supportedFileTypes.includes(fileName.slice(fileName.lastIndexOf('.'))) && attachmentsCounter < 5) {
        attachmentInitial.push(attachemntName);
        attachmentsCounter++;
        f.on('message', buildAttMessageFunction(data[0], attachemntName));
      }
    }
  });
}

function handleAttachments(imap, attachmentObj) {
  let { uid, data, index, attachmentInitial, inlineInitial, supportedFileTypes, attachmentsCounter } = attachmentObj;
  const fileName = data[0]?.disposition?.params?.filename || '';
  if (data[0].type !== 'text' || fileName) {
    const f = imap.fetch(uid, { bodies: [index], struct: true });
    const attachemntName = `${Date.now()}${Math.random() * 10}_${fileName.replace(/\s+/g, '')}`;

    // Extract CID from attachment metadata
    const cid = data[0]?.id || data[0]?.params?.['content-id'] || null;

    if (data[0].disposition.type === 'INLINE') {
      // Store attachment with CID metadata
      inlineInitial.push({
        filename: attachemntName,
        cid: cid ? cid.replace(/^</, '').replace(/>$/, '') : null, // Remove angle brackets if present
        originalFilename: fileName
      });
    } else if (supportedFileTypes.includes(fileName.slice(fileName.lastIndexOf('.'))) && attachmentsCounter < 5) {
      attachmentInitial.push(attachemntName);
      attachmentsCounter++;
    }

    f.on('message', buildAttMessageFunction(data[0], attachemntName));
  }
}

async function onImapEnd(imap, state, agentEmailCredentials, dbName) {
  state.completeArr = state.completeArr.reverse();
  const emailChunks = state.completeArr.map(item => item.join(''));
  state.messageDetails = state.messageDetails.reverse();
  state.inlneattachments = state.inlneattachments.reverse();
  state.finalattachments = state.finalattachments.reverse();

  for (let index = 0; index < emailChunks.length; index++) {
    try {
      let email = cleanHtml(emailChunks[index]);
      if (email !== '') {
        // Pass 'Gmail' as serviceProvider since this is IMAP processing (Gmail configured)
        await processEmailHtml(email, state.messageDetails, state.AllEmails, index, state.inlneattachments, state.bodiesHtmls[index], 'Gmail');
      }
    } catch (err) {
      logEmailProcessing('email_html_processing_error', { messageIndex: index }, { errorType: 'html_processing_failed', errorMessage: err?.message, stack: err?.stack });
      // Push empty body to maintain array alignment
      state.AllEmails.push({ body: '' });
    }
  }

  state.AllEmails = await enrichEmails(state.AllEmails, state, agentEmailCredentials, dbName);

  dumpIntoInboundSQS(state.AllEmails, agentEmailCredentials).then(console.log).catch(console.error);
}

async function enrichEmails(AllEmails, state, agentEmailCredentials, dbName) {
  let countInlineImageScenerio = 0;
  const inlineImagesDB = JSON.parse(JSON.stringify(state.inlneattachments));
  for (const item of AllEmails) {
    try {
      // If inline attachments entry is missing, skip inline-image processing
      if (!state.inlneattachments[countInlineImageScenerio]) {
        console.warn(
          `Warning: inline attachments undefined at index ${countInlineImageScenerio}. Skipping inline-image processing.`
        );
        item.body = cleanEmailBody(item.body, []);
        item.info = state.messageDetails[countInlineImageScenerio] || {};
        item.attachments = state.finalattachments[countInlineImageScenerio] || [];
        item.inlineImages = inlineImagesDB[countInlineImageScenerio] || [];
        item.orginalReceiver = agentEmailCredentials.UserName;
        item.dbName = dbName;
        countInlineImageScenerio++;
        continue;
      }
      const bodyText = item.body || '';
      const inlineImagesOccurence = safeSplit(bodyText, 'cid:').length - 1;
      const newInlineImages = state.inlneattachments[countInlineImageScenerio].length;

      // Use CID-based matching instead of Yahoo-specific reverse hack
      const { orderedAttachments, stats } = matchInlineImagesToCids(bodyText, state.inlneattachments[countInlineImageScenerio]);

      logEmailProcessing('inline_image_matching', { messageIndex: countInlineImageScenerio }, {
        bodyHasCids: inlineImagesOccurence > 0,
        attachmentCount: newInlineImages,
        ...stats
      });

      // Use ordered attachments from CID matching
      state.inlneattachments[countInlineImageScenerio] = orderedAttachments;

      const attachemntsArr = await Promise.all(state.inlneattachments[countInlineImageScenerio].map(async (items) => {
        try {
          // Handle both old format (string) and new format (object with CID)
          const key = typeof items === 'string' ? items : items.filename;

          // For IMAP, files are typically stored directly with key
          // Check if object exists before generating signed URL
          try {
            const headCommand = new HeadObjectCommand({
              Bucket: process.env.EmailBucketV2,
              Key: key
            });
            await s3.send(headCommand);

            const params = {
              Bucket: process.env.EmailBucketV2,
              Key: key
            };
            const command = new GetObjectCommand(params);
            const signedUrl = await getSignedUrl(s3, command, { expiresIn: URL_EXPIRATION_SECONDS });

            // Return object with both URL and CID for potential future use
            return {
              url: signedUrl,
              cid: typeof items === 'object' ? items.cid : null,
              filename: key
            };
          } catch (err) {
            if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
              logEmailProcessing('imap_inline_image_not_found', {}, { path: key, cid: typeof items === 'object' ? items.cid : null, errorType: 'not_found' });
              return null;
            } else {
              throw err;
            }
          }
        } catch (err) {
          logEmailProcessing('imap_inline_image_error', {}, { errorType: 'image_processing_failed', imageName: typeof items === 'string' ? items : items.filename, errorMessage: err?.message });
          return null;
        }
      }));

      // Filter out null values and extract URLs for backward compatibility
      const validAttachments = attachemntsArr.filter(att => att !== null);
      const attachmentUrls = validAttachments.map(att => att.url);
      state.inlneattachments[countInlineImageScenerio] = attachmentUrls;

      item.body = cleanEmailBody(item.body, attachmentUrls);
      item.info = state.messageDetails[countInlineImageScenerio];
      item.attachments = state.finalattachments[countInlineImageScenerio];
      item.inlineImages = inlineImagesDB[countInlineImageScenerio];
      item.orginalReceiver = agentEmailCredentials.UserName;
      item.dbName = dbName;

      countInlineImageScenerio++;
    } catch (err) {
      logEmailProcessing('imap_email_enrichment_error', { messageIndex: countInlineImageScenerio }, { errorType: 'enrichment_failed', errorMessage: err?.message, stack: err?.stack });
      // Set safe defaults
      item.body = cleanEmailBody(item.body || '', []);
      item.info = state.messageDetails[countInlineImageScenerio] || {};
      item.attachments = state.finalattachments[countInlineImageScenerio] || [];
      item.inlineImages = inlineImagesDB[countInlineImageScenerio] || [];
      item.orginalReceiver = agentEmailCredentials.UserName;
      item.dbName = dbName;
      countInlineImageScenerio++;
    }
  }

  return AllEmails;
}

async function dumpIntoInboundSQS(AllEmails, agentEmailCredentials) {
  const sqsMessageId = `${Date.now()}`;
  const arrToResolve = AllEmails?.map((item, i) => {
    try {
      // Validate payload before sending
      const validation = validateEmailPayload(item);
      if (!validation.isValid) {
        logEmailProcessing('invalid_payload', { messageIndex: i, customerId: item?.dbName }, { errors: validation.errors });
        return Promise.resolve({ skipped: true, errors: validation.errors });
      }

      // Log warnings for non-critical issues
      if (validation.warnings.length > 0) {
        logEmailProcessing('payload_warnings', { messageIndex: i, customerId: item?.dbName }, { warnings: validation.warnings });
      }

      item.EmailContactFlowId = agentEmailCredentials.EmailContactFlowId;
      const fromEmailRaw = safeArrayAccess(safeGet(item, 'info.from', []), 0, '');
      const fromEmail = extractEmail(fromEmailRaw);
      const params = {
        MessageGroupId: sqsMessageId,
        MessageDeduplicationId: `${fromEmail}${sqsMessageId}${i}`,
        MessageBody: JSON.stringify(item),
        QueueUrl: process.env.InboundSqsEmailV2
      };
      const command = new SendMessageCommand(params);
      return sqs.send(command);
    } catch (err) {
      logEmailProcessing('imap_sqs_message_error', { messageIndex: i }, { errorType: 'sqs_send_failed', errorMessage: err?.message, stack: err?.stack });
      return Promise.resolve({ error: err.message });
    }
  });

  return Promise.all(arrToResolve);
}

/**
 * Extracts CID references from HTML
 */
function extractCidsFromHtml(html) {
  const cidRegex = /cid:([^'">\s]+)/g;
  const cidMatches = [];
  let match;
  while ((match = cidRegex.exec(html)) !== null) {
    cidMatches.push(match[1]);
  }
  return cidMatches;
}

/**
 * Extracts CID from attachment object
 */
function getAttachmentCid(attachment) {
  return typeof attachment === 'object' ? (attachment.cid || attachment.contentId) : null;
}

/**
 * Finds attachment matching CID (case-insensitive)
 */
function findMatchingAttachment(cid, attachments, usedAttachments) {
  for (let i = 0; i < attachments.length; i++) {
    if (usedAttachments.has(i)) continue;

    const attCid = getAttachmentCid(attachments[i]);
    if (attCid && attCid.toLowerCase() === cid.toLowerCase()) {
      return { attachment: attachments[i], index: i };
    }
  }
  return null;
}

/**
 * Finds first unused attachment as fallback
 */
function findFallbackAttachment(attachments, usedAttachments) {
  for (let i = 0; i < attachments.length; i++) {
    if (!usedAttachments.has(i)) {
      return { attachment: attachments[i], index: i };
    }
  }
  return null;
}

/**
 * Processes single CID match
 */
function processCidMatch(cid, index, attachments, usedAttachments, stats) {
  const match = findMatchingAttachment(cid, attachments, usedAttachments);

  if (match) {
    usedAttachments.add(match.index);
    stats.matchedCount++;
    return match.attachment;
  }

  const fallback = findFallbackAttachment(attachments, usedAttachments);
  if (fallback) {
    usedAttachments.add(fallback.index);
    stats.fallbackCount++;
    logEmailProcessing('cid_match_fallback', {}, {
      cidIndex: index,
      cid,
      fallbackAttachment: typeof fallback.attachment === 'string' ? fallback.attachment : fallback.attachment?.filename
    });
    return fallback.attachment;
  }

  return null;
}

/**
 * Matches inline image attachments to CIDs found in HTML
 * Replaces Yahoo-specific reverse hack with CID-based matching
 * @param {string} html - Email HTML body containing cid: references
 * @param {Array} attachments - Array of attachment filenames or objects
 * @returns {Object} { orderedAttachments: Array, stats: Object }
 */
function matchInlineImagesToCids(html, attachments) {
  try {
    if (!html || typeof html !== 'string' || !Array.isArray(attachments)) {
      return { orderedAttachments: attachments || [], stats: { cidCount: 0, matchedCount: 0, fallbackCount: 0 } };
    }

    const cidMatches = extractCidsFromHtml(html);

    if (cidMatches.length === 0) {
      logEmailProcessing('cid_extraction', {}, { cidCount: 0, attachmentCount: attachments.length, action: 'no_cids_found' });
      return { orderedAttachments: attachments, stats: { cidCount: 0, matchedCount: 0, fallbackCount: 0 } };
    }

    logEmailProcessing('cid_extraction', {}, { cidCount: cidMatches.length, attachmentCount: attachments.length });

    const orderedAttachments = [];
    const usedAttachments = new Set();
    const stats = { cidCount: cidMatches.length, matchedCount: 0, fallbackCount: 0 };

    cidMatches.forEach((cid, index) => {
      const matchedAttachment = processCidMatch(cid, index, attachments, usedAttachments, stats);
      if (matchedAttachment) {
        orderedAttachments.push(matchedAttachment);
      }
    });

    logEmailProcessing('cid_matching_complete', {}, stats);
    return { orderedAttachments, stats };
  } catch (err) {
    logEmailProcessing('cid_matching_error', {}, { errorType: 'cid_matching_failed', errorMessage: err?.message, stack: err?.stack });
    return { orderedAttachments: attachments || [], stats: { cidCount: 0, matchedCount: 0, fallbackCount: 0, error: true } };
  }
}

function cleanEmailBody(body, attachments) {
  try {
    if (!body || typeof body !== 'string') {
      return '';
    }

    if (body.startsWith('undefined')) {
      body = body.slice('undefined'.length);
    }
    body = body.split('\'>\'>').join('\'>').split('\'\'>\'>').join('\'\'>');

    if (Array.isArray(attachments) && attachments.length > 0) {
      attachments.forEach((url) => {
        if (body?.includes('cid:')) {
          const bodySplit = safeSplit(body, 'cid:');
          const first = safeArrayAccess(bodySplit, 0, '');
          const rest = bodySplit.slice(1).join('cid:');
          const restSplit = safeSplit(rest, '>');
          const restt = restSplit.slice(1).join('>');
          body = `${first}${url}'>${restt}`;
        }
      });
    }
    return body;
  } catch (err) {
    console.error('Error in cleanEmailBody:', err);
    return body || '';
  }
}

function generateRandomNumber() {
  let randomNumber = Math.floor(1000000000 + Math.random() * 9000000000);
  return randomNumber.toString().substring(0, 10);
}

function generateAttachmentKey(attachment, isInline) {
  const lastIndex = attachment.name.lastIndexOf(".");
  const fileExtension = attachment.name.substring(lastIndex + 1);

  if (isInline) {
    const contentId = attachment.contentId ? `-${attachment.contentId.replace(/[<>@]/g, '')}` : '';
    return `Outlook-Attachment${contentId}.${fileExtension}`;
  }

  const uniqueFileName = generateRandomNumber();
  return `Outlook-Attachment-${uniqueFileName}.${fileExtension}`;
}

async function saveAttachmentToS3(options) {
  const { attachment, accessToken, customerId, conversationId, messageId, imageNames, user, inlineImagesMap } = options;

  let obj2 = {
    method: 'GET',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${user}/messages/${messageId}/attachments/${attachment.id}/$value`,
    responseType: 'arraybuffer'
  };

  let response = null;
  // ai_generated_code - retry throttled Graph attachment download without altering downstream flow
  const maxRetryAttempts = 5;
  for (let attempt = 0; attempt <= maxRetryAttempts; attempt++) {
    try {
      response = await axios(obj2);
      break;
    } catch (err) {
      const isThrottled = err?.response?.status === 429;
      if (!isThrottled || attempt === maxRetryAttempts) {
        throw err;
      }
      const retryAfterSec = Number(err?.response?.headers?.['retry-after']);
      const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? retryAfterSec * 1000
        : Math.min(1000 * Math.pow(2, attempt), 8000);
      logEmailProcessing('outlook_attachment_retry', { messageId }, {
        attachmentId: attachment?.id,
        attempt: attempt + 1,
        waitMs
      });
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
  }
  let buffer = response.data;
  // ai_generated_code - release axios response and request config to free memory during S3 upload
  response = null;
  obj2 = null;
  const isInline = inlineImagesMap !== null;
  let key;
  try {
    key = generateAttachmentKey(attachment, isInline);
    imageNames.push(key);

    // Store contentId to S3 key mapping for inline images
    if (inlineImagesMap && attachment.contentId) {
      inlineImagesMap[attachment.contentId] = key;
    }

    const finalKey = `${customerId}/${conversationId}/${key}`;
    const command = new PutObjectCommand({
      Bucket: process.env.EmailBucketV2,
      Key: finalKey,
      Body: buffer
    });
    await s3.send(command);
    buffer = null;
  }
  catch (error) {
    buffer = null;
    logEmailProcessing('outlook_attachment_save_error', { attachmentName: attachment?.name, isInline: isInline, s3Key: key }, { errorType: 's3_upload_failed', errorMessage: error?.message, stack: error?.stack });
  }
}
/**
 * Fetches unread messages from Outlook inbox
 */
const fetchOutlookUnreadMessages = async (accessToken, agentEmailCredentials) => {
  const emailLimit = parseInt(process.env.EmailFetchLimit) || 3;
  let messageObj = {
    method: 'GET',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${agentEmailCredentials.UserName}/mailFolders/inbox/messages?$filter=isRead eq false and not(categories/any(a: a eq 'TeamsMessage'))&$top=${emailLimit}`
  };

  // ai_generated_code - extract only needed data, discard axios response envelope to free memory
  const response = await axios(messageObj);
  const value = (response.data.value || []).reverse();
  logEmailProcessing('outlook_messages_retrieved', {}, { messageCount: value.length });
  return { value };
};


/**
 * Fetches attachments for a specific message
 */
const fetchOutlookMessageAttachments = async (accessToken, agentEmailCredentials, messageId) => {
  let getAttachmentsObj = {
    method: 'GET',
    headers: { 'Authorization': 'Bearer' + ' ' + accessToken },
    url: `https://graph.microsoft.com/v1.0/users/${agentEmailCredentials.UserName}/messages/${messageId}/attachments`
  };

  // ai_generated_code - strip contentBytes from each attachment to free memory; contentId preserved for inline images
  let response = await axios(getAttachmentsObj);
  let rawValue = response.data.value || [];
  const attachmentsList = rawValue.map(({ contentBytes, ...rest }) => rest);
  rawValue = null;
  response = null;
  logEmailProcessing('outlook_attachments_retrieved', { messageId }, {
    attachmentCount: attachmentsList.length,
    attachments: attachmentsList.map(a => ({ name: a.name, size: a.size, isInline: a.isInline }))
  });
  return attachmentsList;
};

/**
 * Processes message attachments (body images and inline images)
 */
// ai_generated_code - receives attachment array directly, processes in batches of 5 to limit concurrent memory usage
const processOutlookAttachments = async (attachmentsList, messageId, accessToken, dbName, message, agentEmailCredentials) => {
  let bodyImagesNames = [];
  let inlineImagesNames = [];
  let inlineImagesMap = {}; // Map contentId to S3 key
  const BATCH_SIZE = 3;
  try {

    if (attachmentsList.length) {
      let inlineImages = attachmentsList.filter(item => item.isInline);
      let bodyImages = attachmentsList.filter(item => !item.isInline);

      // ai_generated_code - process body attachments in batches of 3 to limit concurrent memory usage
      for (let i = 0; i < bodyImages.length; i += BATCH_SIZE) {
        const batch = bodyImages.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(attachment =>
          saveAttachmentToS3({
            attachment,
            accessToken,
            customerId: dbName,
            conversationId: message.conversationId,
            messageId: message.id,
            imageNames: bodyImagesNames,
            user: agentEmailCredentials.UserName,
            inlineImagesMap: null
          })
        ));
      }

      // ai_generated_code - process inline attachments in batches of 5 to limit concurrent memory usage
      for (let i = 0; i < inlineImages.length; i += BATCH_SIZE) {
        const batch = inlineImages.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(attachment =>
          saveAttachmentToS3({
            attachment,
            accessToken,
            customerId: dbName,
            conversationId: message.conversationId,
            messageId: message.id,
            imageNames: inlineImagesNames,
            user: agentEmailCredentials.UserName,
            inlineImagesMap
          })
        ));
      }

      logEmailProcessing('outlook_attachments_processed', { messageId }, { bodyImages: bodyImagesNames, inlineImages: inlineImagesNames });
    }

    return { bodyImagesNames, inlineImagesNames, inlineImagesMap };
  } catch (error) {
    logEmailProcessing('outlook_attachments_processing_error', { messageId }, {
      attachmentCount: attachmentsList?.length,
      attachments: attachmentsList?.map(a => ({ name: a.name, size: a.size, isInline: a.isInline }))
    });
    console.error(`Error while processing attachments for messageId: ${messageId}`, { error, agentEmailCredentials });
    return { bodyImagesNames: [], inlineImagesNames: [], inlineImagesMap: {} };
  }
};

/**
 * Checks if S3 object exists at given path
 */
const checkS3ObjectExists = async (key) => {
  const headCommand = new HeadObjectCommand({
    Bucket: process.env.EmailBucketV2,
    Key: key
  });
  await s3.send(headCommand);
};

/**
 * Resolves S3 key by checking primary path, then fallback
 */
const resolveS3Key = async (s3Key, dbName, conversationId, messageId, contentId) => {
  const primaryPath = `${dbName}/${conversationId}/${s3Key}`;

  try {
    await checkS3ObjectExists(primaryPath);
    logEmailProcessing('outlook_inline_image_found', { messageId }, { contentId, path: primaryPath });
    return primaryPath;
  } catch (err) {
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
      logEmailProcessing('outlook_inline_image_primary_not_found', { messageId }, { contentId, primaryPath });
      return await resolveFallbackKey(s3Key, messageId, contentId, primaryPath);
    }
    throw err;
  }
};

/**
 * Attempts to resolve fallback S3 key
 */
const resolveFallbackKey = async (s3Key, messageId, contentId, primaryPath) => {
  try {
    await checkS3ObjectExists(s3Key);
    logEmailProcessing('outlook_inline_image_found_fallback', { messageId }, { contentId, fallbackPath: s3Key });
    return s3Key;
  } catch (error) {
    if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
      console.warn(`Warning: Inline image not found at either path. Primary: ${primaryPath}, Fallback: ${s3Key}`);
      return null;
    }
    throw error;
  }
};

/**
 * Generates signed URL for given S3 key
 */
const generateSignedUrl = async (key) => {
  const params = { Bucket: process.env.EmailBucketV2, Key: key };
  const command = new GetObjectCommand(params);
  return await getSignedUrl(s3, command, { expiresIn: URL_EXPIRATION_SECONDS });
};

/**
 * Processes single inline image entry
 */
const processInlineImage = async (contentId, s3Key, dbName, message) => {
  try {
    const finalKey = await resolveS3Key(s3Key, dbName, message.conversationId, message?.id, contentId);
    if (finalKey) {
      return await generateSignedUrl(finalKey);
    }
    return null;
  } catch (err) {
    logEmailProcessing('outlook_inline_image_error', { messageId: message?.id }, {
      errorType: 'image_processing_failed', contentId, errorMessage: err?.message, stack: err?.stack
    });
    return null;
  }
};

/**
 * Generates signed URLs for inline images
 */
const generateInlineImageSignedUrls = async (inlineImagesMap, dbName, message) => {
  const contentIdToUrlMap = {};

  for (const [contentId, s3Key] of Object.entries(inlineImagesMap)) {
    const signedUrl = await processInlineImage(contentId, s3Key, dbName, message);
    if (signedUrl) {
      contentIdToUrlMap[contentId] = signedUrl;
    }
  }

  return contentIdToUrlMap;
};

/**
 * Extracts email metadata (from, to, cc, bcc, subject, date)
 */
const extractOutlookEmailMetadata = (message) => {
  let from = [safeGet(message, 'from.emailAddress.address', 'unknown@unknown.com')];
  let to = (message.toRecipients || []).map(item => {
    return safeGet(item, 'emailAddress.address', '');
  }).filter(email => email);
  let cc = (message.ccRecipients || []).map(item => {
    return safeGet(item, 'emailAddress.address', '');
  }).filter(email => email);
  let bcc = (message.bccRecipients || []).map(item => {
    return safeGet(item, 'emailAddress.address', '');
  }).filter(email => email);
  let date = [message.receivedDateTime];
  let subject = [message.subject || '(no subject)'];

  return { from, to, cc, bcc, date, subject };
};

/**
 * Processes email body and replaces cid: references with signed URLs
 */
const processOutlookEmailBody = (message, contentIdToUrlMap) => {
  let body = safeGet(message, 'body.content', '');
  logEmailProcessing('outlook_body_extracted', { messageId: message?.id }, { bodyLength: body?.length });

  let final = { info: {} };
  final.body = cleanHtml(body);
  body = completeEmailHtmlProcessForOutlook(final.body);
  logEmailProcessing('outlook_html_processed', { messageId: message?.id }, { processedBodyLength: body?.length });
  
  // Replace cid: references with actual URLs using contentId mapping
  for (const [contentId, signedUrl] of Object.entries(contentIdToUrlMap)) {
    // Match cid:contentId pattern and replace with signed URL
    const cidPattern = new RegExp(`cid:${contentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    body = body.replace(cidPattern, signedUrl);
  }

  final.body = completeEmailHtmlProcessForOutlook(body);
  return final.body;
};

/**
 * Builds the final email object with all metadata and processed content
 */
const buildOutlookEmailObject = (params) => {
  const { message, processedBody, metadata, bodyImagesNames, inlineImagesNames, dbName, agentEmailCredentials, accessToken } = params;
  let final = { info: {} };
  final.body = processedBody;
  final.messageText = getEmailMessageText(processedBody);
  final.info.from = metadata.from;
  final.info.to = metadata.to;
  final.info.cc = metadata.cc;
  final.info.bcc = metadata.bcc;
  final.info.date = metadata.date;
  final.orginalReceiver = agentEmailCredentials.UserName;
  final.info.subject = metadata.subject;
  final.attachments = bodyImagesNames;
  final.inlineImages = inlineImagesNames;
  final.dbName = dbName;
  final.messageId = message.id;
  final.ServiceProvider = 'Outlook';
  final.conversationId = message.conversationId;
  final.messageIdOutlook = message.id;
  final.accessToken = accessToken;
  return final;
};

const readOutlookEmails = async (accessToken, agentEmailCredentials, dbName, AllEmails) => {
  let messages = await fetchOutlookUnreadMessages(accessToken, agentEmailCredentials);
  // ai_generated_code - index-based loop to null processed messages and release memory between iterations
  for (let i = 0; i < messages.value.length; i++) {
    const message = messages.value[i];
    try {
      logEmailProcessing('outlook_message', { messageId: message?.id }, { hasBody: !!message?.body, hasAttachments: message?.hasAttachments });

      // Validate message structure
      if (!message?.id) {
        console.error('Invalid message structure, skipping:', message);
        messages.value[i] = null;
        continue;
      }

      // Fetch message attachments
      let emailMessageAttachments = await fetchOutlookMessageAttachments(accessToken, agentEmailCredentials, message.id);

      // Process attachments (body images and inline images)
      const { bodyImagesNames, inlineImagesNames, inlineImagesMap } = await processOutlookAttachments(
        emailMessageAttachments,
        message.id,
        accessToken,
        dbName,
        message,
        agentEmailCredentials
      );

      // ai_generated_code - release attachment metadata after S3 uploads complete
      emailMessageAttachments = null;

      // Generate signed URLs for inline images
      let contentIdToUrlMap = await generateInlineImageSignedUrls(inlineImagesMap, dbName, message);

      // Extract email metadata
      const metadata = extractOutlookEmailMetadata(message);
      logEmailProcessing('outlook_email_metadata_extracted', { messageId: message?.id }, { metadata });
      // Process email body and replace cid: references
      const processedBody = processOutlookEmailBody(message, contentIdToUrlMap);

      // ai_generated_code - release intermediate maps and raw message body to free memory
      contentIdToUrlMap = null;
      if (message.body) message.body = null;

      // Build final email object
      const final = buildOutlookEmailObject(
        {
          message,
          processedBody,
          metadata,
          bodyImagesNames,
          inlineImagesNames,
          dbName,
          agentEmailCredentials,
          accessToken
        }
      );

      // Ensure attachments are JSON stringified for proper storage
      final.attachments = JSON.stringify(final.attachments || []);
      final.inlineImages = JSON.stringify(final.inlineImages || []);

      AllEmails.push(final);

      // ai_generated_code - release processed message from array to free memory for next iteration
      messages.value[i] = null;

    } catch (err) {
      console.error('Error processing Outlook message:', err, { messageId: message?.id });
      messages.value[i] = null;
      // Continue to next message
      continue;
    }
  }
  logEmailProcessing('outlook_batch_complete', {}, {
    totalProcessed: AllEmails.length,
    messageIds: AllEmails.map(e => e.messageId)
  });
  return messages;
}
const readEmailsAndSendToProcessEmailV2 = async (agentEmailCredentials, accessToken, dbName) => {
  try {
    let AllEmails = [];
    // Make a GET request to retrieve the email

    // ai_generated_code - one batch per invocation (max 5 via Graph $top); next EventBridge run picks up remaining unread
    await readOutlookEmails(accessToken, agentEmailCredentials, dbName, AllEmails);
    const dumpIntoInboundSQS = async () => {
      const sqsMessageId = `${Date.now()}`;
      let a = 0;
      for (const item of AllEmails) {
        // Validate payload before sending
        const validation = validateEmailPayload(item);
        if (!validation.isValid) {
          logEmailProcessing('invalid_payload', { messageIndex: a, customerId: item?.dbName, messageId: item?.messageId }, { errors: validation.errors });
          a++;
          continue; // Skip invalid payload
        }

        // Log warnings for non-critical issues
        if (validation.warnings.length > 0) {
          logEmailProcessing('payload_warnings', { messageIndex: a, customerId: item?.dbName, messageId: item?.messageId }, { warnings: validation.warnings });
        }

        item.EmailContactFlowId = agentEmailCredentials.EmailContactFlowId;
        const fromEmailRaw = safeArrayAccess(safeGet(item, 'info.from', []), 0, '');
        const fromEmail = extractEmail(fromEmailRaw);
        const params = {
          MessageGroupId: sqsMessageId,
          MessageDeduplicationId: `${fromEmail}${sqsMessageId}${a}`,
          MessageBody: JSON.stringify(item),
          QueueUrl: process.env.InboundSqsEmailV2
        };
        const command = new SendMessageCommand(params);
        await sqs.send(command);
        a++;
      }
      return 'DONE';
    };
    // ai_generated_code - await SQS dump so AllEmails can be GC'd before Lambda freezes
    try {
      const data = await dumpIntoInboundSQS();
      logEmailProcessing('outlook_sqs_batch_sent', {}, { result: data });
    } catch (err) {
      logEmailProcessing('outlook_sqs_batch_error', {}, { errorType: 'sqs_batch_failed', errorMessage: err?.message, stack: err?.stack });
    } finally {
      AllEmails.length = 0;
      AllEmails = null;
    }
  }
  catch (error) {
    console.error('Error retrieving inline images:', error);
    throw error;
  }
};
const getAccessToken = async (agentEmailCredentials) => {
  try {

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

    await axios(options).then(async res => {
      let response = JSON.stringify(res.data);
      if (response) {
        let token = JSON.parse(response)
        try {
          accessToken = token.access_token;
        }
        catch (err) {
          console.log("Error while parsing access token response:", { err });
        }
      }
    });
    return accessToken;
  }
  catch (err) {
    console.error("Error while getting access token:", { err, agentEmailCredentials });
    return null;
  }
}
const imapOutlookProcessing = async (agentEmailCredentials, dbName) => {
  try {
    const credentialKey = 'CL-sC-admin-cognito-admin';
    // TOKEN
    let decryptSecret = await decryptAES(agentEmailCredentials.ClientSecret, credentialKey)
    console.log({ decryptSecret })
    agentEmailCredentials.ClientSecret = decryptSecret;
    let accessToken = await getAccessToken(agentEmailCredentials);
    if (accessToken) {
      await readEmailsAndSendToProcessEmailV2(agentEmailCredentials, accessToken, dbName);
    }
  }
  catch (err) {
    console.log({ err })
  }
}
// ai_generated_code - extracted as standalone async function for proper await support
const getEnabledEmailServiceUsers = async (saasAccountId, saasRegion) => {
  const EmailCredentials = [];
  const saasEmailCustomers = await getSaasEmailCustomers(saasAccountId, saasRegion);
  console.log("saasEmailCustomers:", saasEmailCustomers);

  if (!saasEmailCustomers || saasEmailCustomers.length === 0) {
    console.warn(`WARN: No email customers configured for this SaaS layer — accountId=${saasAccountId} region=${saasRegion}`);
    return [];
  }

  for (const item of saasEmailCustomers) {
    let conDB = null;
    try {
      const AWSCustomerId = item.AWSCustomerID;
      conDB = await rds.createConnectionwithDB(AWSCustomerId, false);

      if (conDB.message === 'DB NOT FOUND IN SECRET MANAGER') {
        console.log("DB Not Found!");
        continue;
      }

      const isOmniEmailEnabled = await checkOmniEmailConfig(conDB);

      if (isOmniEmailEnabled) {
        const organizationEmails = await getOrganizationEmails(conDB);
        await rds.endConnection(conDB);

        if (organizationEmails) {
          organizationEmails.push(AWSCustomerId);
          EmailCredentials.push(organizationEmails);
        }
      } else {
        console.log("OmniEmail configuration is not enabled");
        await rds.endConnection(conDB);
      }
    }
    catch (err) {
      if (conDB) { await rds.endConnection(conDB); }
      console.error(`ERROR: Email processing failed for CustomerID=${item?.AWSCustomerID}`, { error: err?.message });
    }
  }

  return EmailCredentials;
};

// ai_generated_code - async handler with callbackWaitsForEmptyEventLoop=false for proper GC between invocations
exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  const lambdaARN = context.invokedFunctionArn;
  const { region: saasRegion, accountId: saasAccountId } = resolveSaasIdentity(lambdaARN);
  console.log("SaaS Identity resolved =>", { saasRegion, saasAccountId });

  const data = await getEnabledEmailServiceUsers(saasAccountId, saasRegion);

  for (const item of data) {
    const [dbName] = item.slice(-1);

    for (const agentEmailCredentials of item) {
      console.log({ agentEmailCredentials })
      if (agentEmailCredentials.ServiceProvider === 'Outlook') {
        console.log('Under Outlook')
        await imapOutlookProcessing(agentEmailCredentials, dbName)
      }
      else {
        console.log('Under Gmail')
        await imapProcessing(agentEmailCredentials, dbName);
      }
    }
  }
};
//AI-Generated-Code
// Helper function to resolve SaaS identity from Lambda ARN 
const resolveSaasIdentity = (arn) => {
  if (!arn || typeof arn !== 'string') {
    const msg = 'ERROR: Unable to resolve SaaS identity from invokedFunctionArn — ARN is missing or invalid';
    console.error(msg, { arn });
    throw new Error(msg);
  }

  const parts = arn.split(':');
  if (parts.length < 5 || parts[0] !== 'arn' || parts[1] !== 'aws') {
    const msg = 'ERROR: Unable to resolve SaaS identity from invokedFunctionArn — unexpected ARN structure';
    console.error(msg, { arn, segments: parts.length });
    throw new Error(msg);
  }

  const region = parts[3];
  const accountId = parts[4];

  if (!region || !accountId) {
    const msg = 'ERROR: Unable to resolve SaaS identity from invokedFunctionArn — region or accountId could not be extracted';
    console.error(msg, { arn, region, accountId });
    throw new Error(msg);
  }

  return { region, accountId };
};

//AI-Generated-Code
const getSaasEmailCustomers = async (saasAccountId, saasRegion) => {
  const now = Date.now();
  if (cachedEmailCustomers && cacheTimestamp && (now - cacheTimestamp) < CACHE_TTL_MS) {
    console.log('Using cached SaaS email customers', { count: cachedEmailCustomers.length, cacheAgeMs: now - cacheTimestamp });
    return cachedEmailCustomers;
  }

  // ai_generated_code - release stale cache before DB fetch to free memory regardless of result size
  cachedEmailCustomers = null;
  cacheTimestamp = null;
  console.log('Loading SaaS email customers from DB', { saasAccountId, saasRegion });
  try {
    const sql = `
    SELECT mc.AWSCustomerID
    FROM Master_Configuration mc
    JOIN OmniCustomerDetails ocd ON mc.AWSCustomerID = ocd.AWSCustomerID
    WHERE mc.Email = 1
    AND ocd.SaaSAccountID = ?
    AND ocd.SaaSAccountRegion = ?
    AND ocd.SaaSAccountID IS NOT NULL
    AND ocd.SaaSAccountRegion IS NOT NULL;`;
    const con = await rds.createConnectionwithDB('omningage', false);
    const result = await rds.getRecordFromRDS(con, sql, [saasAccountId, saasRegion]);
    await rds.endConnection(con);

    if (result.length > 0) {
      cachedEmailCustomers = result;
      cacheTimestamp = now;
    }
    console.log('SaaS email customers loaded and cached', { count: result.length, saasAccountId, saasRegion });
    return result;
  } catch (err) {
    console.error('ERROR: Failed to load SaaS email customers', { saasAccountId, saasRegion, error: err.message });
    throw err;
  }
};

const checkOmniEmailConfig = async (conDB) => {
  try {
    const configCheckQuery = `SELECT value FROM Admin_Configurations_V2 WHERE configName = 'OmniEmail'`;
    const configResult = await rds.getRecordFromRDS(conDB, configCheckQuery, []);
    return configResult?.length > 0 && (configResult[0].value === 1 || configResult[0].value === '1');
  } catch (err) {
    console.error('Error in checkOmniEmailConfig:', err);
    return false;
  }
};

const getOrganizationEmails = async (conDB) => {
  try {
    const sql_query = `SELECT * from Organization_Email`;
    const result = await rds.getRecordFromRDS(conDB, sql_query, []);
    return result;
  } catch (err) {
    console.error('Error in getOrganizationEmails:', err);
    return null;
  }
};