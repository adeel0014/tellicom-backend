const rds = require("rds");
const { S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const PDFDocument = require("rds/node_modules/pdfkit");
const MarkdownIt = require('rds/node_modules/markdown-it');

// Initialize markdown-it with options
const md = new MarkdownIt({
  html: false,       // Disable HTML tags for security
  linkify: true,     // Autoconvert URL-like text to links
  typographer: true, // Enable smartquotes
  breaks: true       // Convert \n to <br>
});
 
exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Event:", JSON.stringify(event));
 
  const requestParams = {
    UserId: event.headers.userid || event.headers.Userid,
    RecordingId: event.queryStringParameters.recordingId,
    ContactId: event.queryStringParameters.ContactId,
    channel: event.queryStringParameters.channel,
    contactPhone: event.queryStringParameters.contactPhone,
    contactDate: event.queryStringParameters.contactDate,
    agentName: event.queryStringParameters.agentName,
    threadId: event.queryStringParameters.threadId,
    eventType: event.queryStringParameters.EventType || event.queryStringParameters.eventType,
    module: event.queryStringParameters.Module || event.queryStringParameters.module,
    subModule: event.queryStringParameters.SubModule || event.queryStringParameters.subModule,
    reason: event.queryStringParameters.Reason || event.queryStringParameters.reason,
    createdBy: event.queryStringParameters.CreatedBy || event.queryStringParameters.createdBy,
    configName: event.queryStringParameters.ConfigName || event.queryStringParameters.configName
  };
  console.log("Request Params:", requestParams);
 
  const { s3, S3BucketName, conDB, response } = await initializeServices(requestParams.UserId);
  console.log("S3 Bucket Name:", S3BucketName);
 
  try {
    // Handle EMAIL channel separately
    if (requestParams.channel === "EMAIL") {
      // Check if threadId is provided (Omni Email) or ContactId (Connect Email)
      if (requestParams.threadId !== "null" && requestParams.threadId) {
        return await handleOmniEmailChannel({userId: requestParams.UserId, threadId: requestParams.threadId, conDB, s3Client: s3, S3BucketName, response, callback, requestParams});
      } else {
        return await handleEmailChannel({ userId: requestParams.UserId, contactId: requestParams.ContactId, S3BucketName, s3Client: s3, response, callback, requestParams});
      }
    }
    const transcriptKey = await getTranscriptKey(requestParams, conDB, s3, S3BucketName);
    console.log("Transcript Key:", transcriptKey);
   
    const transcriptContent = await fetchTranscriptContent(transcriptKey, s3, S3BucketName);
    console.log("Transcript Content Length:", transcriptContent?.length);
    console.log("Transcript Content:", transcriptContent);
   
   
    const pdfBuffer = await generatePDF(transcriptContent, requestParams);
    console.log("PDF Buffer Length:", pdfBuffer?.length);
   
    const pdfUrl = await uploadPDFAndGetUrl(pdfBuffer, requestParams.RecordingId, s3, S3BucketName);
    console.log("PDF URL generated:", pdfUrl);
   
    response.statusCode = 200;
    response.headers = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload"
    };
    response.body = JSON.stringify({ url: pdfUrl });
    console.log("Response prepared successfully");

    await sendAuditEventToSQS({
      userid: requestParams.UserId,
      timeNow: new Date().toISOString(),
      ContactId: requestParams.ContactId,
      eventType: requestParams.eventType,
      module: requestParams.module,
      subModule: requestParams.subModule,
      reason: requestParams.reason,
      createdBy: requestParams.createdBy,
      configName: requestParams.configName
    }, 'DownloadTranscript');
  } catch (error) {
    console.error({ error });
    response.statusCode = 500;
    response.body = JSON.stringify({ error: error.message });
  } finally {
    console.log("Closing DB connection");
    await rds.endConnection(conDB);
    console.log("Sending response:", { statusCode: response.statusCode, hasBody: !!response.body });
    callback(null, response);
  }
};
 
async function initializeServices(UserId) {
  console.log("Initializing services for UserId:", UserId);
  const getTokenData = await rds.getTokenForCrossRoleAccount(UserId, undefined, 1200);
  console.log("Token Data:", { Region: getTokenData.Region, hasStsResp: !!getTokenData.stsResp });
  const { stsResp, SecretData } = getTokenData;
 
  const s3 = stsResp ? new S3Client({
    region: stsResp.Region,
    credentials: {
      accessKeyId: stsResp.Credentials.AccessKeyId,
      secretAccessKey: stsResp.Credentials.SecretAccessKey,
      sessionToken: stsResp.Credentials.SessionToken
    }
  }) : new S3Client({});
 
  return {
    s3,
    S3BucketName: SecretData.S3BucketName,
    conDB: await rds.createConnectionwithDB(UserId, true),
    response: rds.response
  };
}
 
async function getTranscriptKey(requestParams, conDB, s3, S3BucketName) {
  const sqlQuery = `SELECT Location from Recordings where RecordingId = ?`;
  console.log("Fetching recording location for RecordingId:", requestParams.RecordingId);
  const result = await rds.getRecordFromRDS(conDB, sqlQuery, [requestParams.RecordingId]);
  console.log("Recording Location Result:", result);
 
  if (!result?.length || !result[0]?.Location) {
    throw new Error("Recording not found");
  }
 
  const location = result[0].Location;
  const bucketName = location.substring(0, location.indexOf("/"));
  console.log("Bucket Name:", bucketName);
 
  const isChat = requestParams.channel === 'WEB' || location.includes('ChatTranscripts');
  console.log("Is Chat Contact:", isChat);
 
  if (isChat) {
    const transcriptKey = location.substring(location.indexOf("/") + 1);
    console.log("Chat Transcript Key:", transcriptKey);
   
    try {
      const headCommand = new HeadObjectCommand({ Bucket: bucketName, Key: transcriptKey });
      await s3.send(headCommand);
      console.log("Chat transcript file exists");
      return transcriptKey;
    } catch (error) {
      console.log("Chat transcript not found at direct location, trying analysis path", error);
      const { year, month, day } = extractDateParts(location);
      const prefix = `Analysis/Chat/${year}/${month}/${day}/${requestParams.ContactId}_analysis_`;
      console.log("Chat Analysis Prefix:", prefix);
     
      const returnedKey = await getBestKey(prefix, null, bucketName, s3);
      if (!returnedKey?.Contents?.length) {
        throw new Error("Chat transcript not found");
      }
      return returnedKey.Contents[0].Key;
    }
  } else {
    const { year, month, day } = extractDateParts(location);
    console.log("Extracted Date Parts:", { year, month, day });
   
    const prefix = `Analysis/Voice/Redacted/${year}/${month}/${day}/${requestParams.ContactId}_analysis_redacted_`;
    const prefix1 = `Analysis/Voice/${year}/${month}/${day}/${requestParams.ContactId}_analysis_`;
    console.log("S3 Prefixes:", { prefix, prefix1 });
   
    const returnedKey = await getBestKey(prefix, prefix1, bucketName, s3);
    console.log("Returned Key Contents:", returnedKey?.Contents);
   
    if (!returnedKey?.Contents?.length) {
      throw new Error("Voice transcript not found");
    }
   
    return returnedKey.Contents[0].Key;
  }
}
 
async function fetchTranscriptContent(key, s3, bucketName) {
  console.log("Fetching transcript from S3:", { key, bucketName });
  const command = new GetObjectCommand({ Bucket: bucketName, Key: key });
  const url = await getSignedUrl(s3, command, { expiresIn: 3600 });
  console.log("Presigned URL generated:", url);
 
  const response = await fetch(url);
  console.log("Fetch response status:", response.status);
  return await response.text();
}
 
// Helper function to render markdown content in PDF with proper formatting
function renderMarkdownText(doc, content, options = {}) {
  const { width = 450, baseColor = '#333333', baseFontSize = 10 } = options;
 
  let cleanedContent = content
    .replace(/<hr>/gi, '\n---\n')
    .replace(/<\/?(ul|ol|li)>/gi, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
 
  const tokens = md.parse(cleanedContent, {});
 
  doc.fontSize(baseFontSize).fillColor(baseColor).font('Helvetica');
 
  //  List state trackers
  let isOrderedList = false;
  let orderedListCounter = 1;
 
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
 
    if (doc.y > doc.page.height - 100) {
      doc.addPage();
    }
 
    switch (token.type) {
 
      case 'heading_open': {
        doc.moveDown(0.5);
        const level = parseInt(token.tag.replace('h', ''));
        const headingSize = Math.max(baseFontSize + (6 - level) * 2, baseFontSize);
 
        doc.fontSize(headingSize)
          .fillColor('#2C3E50')
          .font('Helvetica-Bold');
        break;
      }
 
      case 'heading_close':
        doc.moveDown(0.5);
        doc.fontSize(baseFontSize)
          .fillColor(baseColor)
          .font('Helvetica');
        break;
 
      case 'paragraph_open':
        doc.moveDown(0.3);
        break;
 
      case 'paragraph_close':
        doc.moveDown(0.5);
        break;
 
      //  ORDERED LIST START
      case 'ordered_list_open':
        isOrderedList = true;
 
        // markdown-it may provide starting index
        orderedListCounter = token.attrs?.find(a => a[0] === 'start')?.[1]
          ? parseInt(token.attrs.find(a => a[0] === 'start')[1])
          : 1;
 
        doc.moveDown(0.3);
        break;
 
      //  ORDERED LIST END
      case 'ordered_list_close':
        isOrderedList = false;
        orderedListCounter = 1;
        doc.moveDown(0.4);
        break;
 
      //  BULLET LIST START
      case 'bullet_list_open':
        doc.moveDown(0.3);
        break;
 
      case 'bullet_list_close':
        doc.moveDown(0.4);
        break;
 
      //  LIST ITEM
      case 'list_item_open':
 
        if (isOrderedList) {
          doc.text(`${orderedListCounter}. `, { continued: true });
          orderedListCounter++;
        } else {
          doc.text('• ', { continued: true });
        }
 
        break;
 
      case 'list_item_close':
        doc.text('');
        doc.moveDown(0.2);
        break;
 
      case 'code_block':
      case 'fence': {
 
        doc.moveDown(0.3);
 
        const codeText = token.content.trim();
        const padding = 8;
        const codeWidth = width;
 
        const codeHeight = doc.heightOfString(codeText, {
          width: codeWidth - padding * 2
        });
 
        const startX = doc.x;
        const startY = doc.y;
 
        doc.save();
        doc.fillColor('#F4F4F4')
          .rect(startX, startY, codeWidth, codeHeight + padding * 2)
          .fill();
        doc.restore();
 
        doc.fillColor('#C7254E')
          .font('Courier')
          .fontSize(9)
          .text(codeText, startX + padding, startY + padding, {
            width: codeWidth - padding * 2
          });
 
        doc.y = startY + codeHeight + padding * 2 + 5;
 
        doc.fontSize(baseFontSize)
          .fillColor(baseColor)
          .font('Helvetica');
 
        break;
      }
 
      case 'blockquote_open':
        doc.moveDown(0.3);
        doc.fillColor('#7F8C8D').font('Helvetica-Oblique');
        break;
 
      case 'blockquote_close':
        doc.moveDown(0.4);
        doc.fillColor(baseColor).font('Helvetica');
        break;
 
      case 'hr':
        doc.moveDown(0.5);
        doc.strokeColor('#CCCCCC')
          .lineWidth(1)
          .moveTo(doc.x, doc.y)
          .lineTo(doc.x + width, doc.y)
          .stroke();
        doc.moveDown(0.5);
        break;
 
      case 'inline':
        renderInlineContent(doc, token.children, { width, baseColor, baseFontSize });
        break;
    }
  }
 
  doc.fontSize(baseFontSize)
    .fillColor(baseColor)
    .font('Helvetica');
}
 
 
 
// Helper function to render inline markdown content
function renderInlineContent(doc, tokens, options = {}) {
  const { width = 450, baseColor = '#333333', baseFontSize = 10 } = options;
 
  if (!tokens || tokens.length === 0) return;
 
  tokens.forEach(token => {
 
    switch (token.type) {
 
      case 'text':
        doc.text(token.content, { width });
        break;
 
      case 'strong_open':
        doc.font('Helvetica-Bold');
        break;
 
      case 'strong_close':
        doc.font('Helvetica');
        break;
 
      case 'em_open':
        doc.font('Helvetica-Oblique');
        break;
 
      case 'em_close':
        doc.font('Helvetica');
        break;
 
      case 'code_inline':
        doc.fillColor('#C7254E')
           .font('Courier')
           .fontSize(baseFontSize - 1)
           .text(token.content, { width });
 
        doc.fillColor(baseColor)
           .font('Helvetica')
           .fontSize(baseFontSize);
        break;
 
      case 'link_open':
        doc.fillColor('#3498DB');
        break;
 
      case 'link_close':
        doc.fillColor(baseColor);
        break;
 
      case 'softbreak':
      case 'hardbreak':
        doc.text('');
        break;
    }
 
  });
}
 
 
// Helper function to parse message data
function parseMessageData(message, isChat) {
  let participantRole, displayName, messageContent;
 
  if (isChat) {
    participantRole = message.ParticipantRole || 'UNKNOWN';
    displayName = message.DisplayName || participantRole;
    messageContent = message.Content || '';
   
    // Skip CONNECTION_ACK
    if (message.Type === 'CONNECTION_ACK') {
      return null;
    }
   
    // Handle EVENT messages
    if (message.Type === 'EVENT') {
      const eventContent = handleEventMessage(message);
      if (!eventContent) return null;
     
      return {
        participantRole: 'SYSTEM',
        displayName: 'SYSTEM_MESSAGE',
        messageContent: eventContent,
        isChat
      };
    }
   
    // Handle interactive messages
    messageContent = handleInteractiveMessage(message, messageContent);
    if (messageContent === null) {
      return null;
    }
  } else {
    participantRole = message.ParticipantId || 'UNKNOWN';
    displayName = message.ParticipantId || 'UNKNOWN';
    messageContent = message.Content || '';
  }
 
  // Skip empty messages
  if (!messageContent || messageContent.trim().length === 0) {
    return null;
  }
 
  // Always treat content as markdown
  return { participantRole, displayName, messageContent, isChat };
}
 
// Helper function to handle event messages
function handleEventMessage(message) {
  const contentType = message.ContentType;
  const role = message.ParticipantRole;
 
  const eventMessages = {
    'application/vnd.amazonaws.connect.event.participant.left': {
      'AGENT': 'Agent has left the conversation',
      'CUSTOMER': 'Customer has left the conversation',
      'SUPERVISOR': 'Supervisor has left the conversation'
    },
    'application/vnd.amazonaws.connect.event.chat.ended': {
      'SYSTEM': 'The conversation has ended'
    },
    'application/vnd.amazonaws.connect.event.participant.joined': {
      'CUSTOMER': 'Customer has joined the conversation',
      'AGENT': 'Agent has joined the conversation',
      'SUPERVISOR': 'Supervisor has joined the conversation'
    }
  };
 
  const messageMap = eventMessages[contentType];
  if (messageMap) {
    return messageMap[role] || messageMap['SYSTEM'] || null;
  }
 
  return null;
}
 
// Helper function to handle interactive messages
function handleInteractiveMessage(message, content) {
  if (message.ContentType !== 'application/vnd.amazonaws.connect.message.interactive') {
    return content;
  }
 
  try {
    const interactiveData = JSON.parse(content);
    if (interactiveData.data?.content?.title) {
      return `[Interactive: ${interactiveData.data.content.title}]`;
    }
    return null;
  } catch (e) {
    console.error("Error parsing interactive message content:", e);
    return null;
  }
}
 
// Helper function to render message in PDF
function renderMessage(doc, messageData) {
  const { participantRole, displayName, messageContent, isChat } = messageData;
  
  if (participantRole === 'CUSTOMER') {
    renderCustomerMessage(doc, messageContent);
  } else if (participantRole === 'AGENT') {
    renderAgentMessage(doc, displayName, messageContent, isChat);
  } else if (participantRole === 'SUPERVISOR') {
    renderSupervisorMessage(doc, displayName, messageContent, isChat);
  } else if (participantRole === 'SYSTEM' || participantRole === 'CUSTOM_BOT') {
    renderSystemMessage(doc, displayName, messageContent);
  } else {
    renderUnknownMessage(doc, displayName, messageContent);
  }
}
 
// Helper function to render customer message
function renderCustomerMessage(doc, content) {
  doc.fontSize(8).fillColor('#999999').font('Helvetica').text('CUSTOMER', { continued: false });
  doc.moveDown(0.3);
 
  // Always render as markdown
  renderMarkdownText(doc, content, { width: 450, baseColor: '#333333', baseFontSize: 10 });
  doc.moveDown(0.3);
}
 
// Helper function to render agent message
function renderAgentMessage(doc, displayName, content, isChat) {
  const label = isChat ? `AGENT (${displayName})` : 'AGENT';
 
  doc.fontSize(8).fillColor('#5BA8D4').font('Helvetica').text(label, { continued: false });
  doc.moveDown(0.3);
 
  // Always render as markdown
  renderMarkdownText(doc, content, { width: 450, baseColor: '#333333', baseFontSize: 10 });
  doc.moveDown(0.3);
}
 
// Helper function to render supervisor message
function renderSupervisorMessage(doc, displayName, content, isChat) {
  const label = isChat ? `SUPERVISOR (${displayName})` : 'SUPERVISOR';
 
  doc.fontSize(8).fillColor('#E67E22').font('Helvetica').text(label, { continued: false });
  doc.moveDown(0.3);
 
  // Always render as markdown
  renderMarkdownText(doc, content, { width: 450, baseColor: '#333333', baseFontSize: 10 });
  doc.moveDown(0.3);
}
 
// Helper function to render system message
function renderSystemMessage(doc, displayName, content) {
  doc.fontSize(8).fillColor('#666666').font('Helvetica').text(displayName, { continued: false });
  doc.moveDown(0.3);
 
  // Always render as markdown
  renderMarkdownText(doc, content, { width: 450, baseColor: '#666666', baseFontSize: 10 });
  doc.moveDown(0.3);
}
 
// Helper function to render unknown message
function renderUnknownMessage(doc, displayName, content) {
  doc.fontSize(8).fillColor('#666666').font('Helvetica').text(displayName, { continued: false });
  doc.moveDown(0.3);
 
  // Always render as markdown
  renderMarkdownText(doc, content, { width: 450, baseColor: '#333333', baseFontSize: 10 });
  doc.moveDown(0.3);
}
 
function generatePDF(content, requestParams) {
  console.log("Generating PDF for RecordingId:", requestParams.RecordingId);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks = [];
   
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => {
      console.log("PDF generation completed");
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', reject);
   
    try {
      const jsonContent = JSON.parse(content);
     
      const isChat = jsonContent.Transcript && Array.isArray(jsonContent.Transcript) &&
                     jsonContent.Transcript.some(t => t.DisplayName || t.Type);
     
      console.log("Transcript Type:", isChat ? "CHAT" : "VOICE");
     
      const contactPhone = requestParams.contactPhone || 'N/A';
      const contactDate = requestParams.contactDate || new Date().toLocaleString('en-GB');
      const agentName = requestParams.agentName || 'N/A';
     
      // Header
      doc.fontSize(20).fillColor('#333333').font('Helvetica-Bold').text(
        isChat ? 'Chat Transcript' : 'Voice Transcript',
        { align: 'center' }
      );
      doc.moveDown(1);
     
      doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);
     
      // Contact Information
      doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Contact: ', 50, doc.y, { continued: true });
      doc.fontSize(11).fillColor('#000000').font('Helvetica').text(contactPhone);
     
      doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Date & Time: ', 50, doc.y + 5, { continued: true });
      doc.fontSize(11).fillColor('#000000').font('Helvetica').text(contactDate);
     
      doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Agent: ', 50, doc.y + 5, { continued: true });
      doc.fontSize(11).fillColor('#000000').font('Helvetica').text(agentName);
     
      doc.moveDown(1.5);
     
      doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);
     
      // Transcript Messages
      const transcript = jsonContent.Transcript || [];
     
      if (Array.isArray(transcript)) {
        transcript.forEach((message) => {
          const messageData = parseMessageData(message, isChat);
         
          if (!messageData) {
            return;
          }
         
          if (doc.y > 700) {
            doc.addPage();
          }
         
          renderMessage(doc, messageData);
          doc.moveDown(0.5);
        });
      } else {
        doc.fontSize(11).fillColor('#333333').font('Helvetica').text(JSON.stringify(transcript), { align: 'left' });
      }
     
    } catch (error) {
      console.error("Error parsing transcript:", error);
      doc.fontSize(12).font('Helvetica').text('Error generating transcript. Invalid format.');
    }
   
    doc.end();
  });
}

// Generate PDF for email thread
function generateEmailPDF(emailContents, emailMetadata, requestParams = {}) {
  console.log("Generating Email PDF for thread with", emailContents.length, "emails");
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks = [];
   
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => {
      console.log("Email PDF generation completed");
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', reject);
   
    try {
      // Header
      doc.fontSize(20).fillColor('#333333').font('Helvetica-Bold').text(
        'Email Transcript',
        { align: 'center' }
      );
      doc.moveDown(1);
     
      doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);
     
      // Contact Information
      const contactPhone = requestParams.contactPhone || 'N/A';
      const contactDate = requestParams.contactDate || 'N/A';
      const agentName = requestParams.agentName || 'N/A';
     
      doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Contact: ', 50, doc.y, { continued: true });
      doc.fontSize(11).fillColor('#000000').font('Helvetica').text(contactPhone);
     
      doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Date & Time: ', 50, doc.y + 5, { continued: true });
      doc.fontSize(11).fillColor('#000000').font('Helvetica').text(contactDate);
     
      doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Agent: ', 50, doc.y + 5, { continued: true });
      doc.fontSize(11).fillColor('#000000').font('Helvetica').text(agentName);
     
      doc.moveDown(1.5);
     
      doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1.5);
     
      // Render each email in the thread
      emailContents.forEach((email, index) => {
        if (email.error || !email.emailBody) {
          console.log("Skipping email with error or no body");
          return;
        }

        // Add page break if needed (not for first email)
        if (index > 0 && doc.y > 650) {
          doc.addPage();
        } else if (index > 0) {
          doc.moveDown(1);
          doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
          doc.moveDown(1);
        }

        // Email metadata section
        doc.fontSize(10).fillColor('#333333').font('Helvetica').text('From: ', 50, doc.y, { continued: true });
        doc.fontSize(10).fillColor('#000000').font('Helvetica').text(email.fromEmail || 'N/A');
       
        doc.fontSize(10).fillColor('#333333').font('Helvetica').text('To: ', 50, doc.y + 5, { continued: true });
        doc.fontSize(10).fillColor('#000000').font('Helvetica').text(email.toEmail || 'N/A');
       
        if (email.ccList && email.ccList.length > 0) {
          doc.fontSize(10).fillColor('#333333').font('Helvetica').text('CC: ', 50, doc.y + 5, { continued: true });
          doc.fontSize(10).fillColor('#000000').font('Helvetica').text(email.ccList.join(', '));
        }
       
        doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Subject: ', 50, doc.y + 5, { continued: true });
        doc.fontSize(10).fillColor('#000000').font('Helvetica').text(email.subject || 'N/A');
       
        doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Date: ', 50, doc.y + 5, { continued: true });
        doc.fontSize(10).fillColor('#000000').font('Helvetica').text(
          email.date ? new Date(email.date).toLocaleString('en-GB') : 'N/A'
        );
       
        doc.moveDown(1);
       
        // Email body
        const emailBody = extractEmailBody(email.emailBody);
        if (emailBody) {
          // Check if we need a new page before rendering body
          if (doc.y > 700) {
            doc.addPage();
          }
         
          // Render email body as markdown
          renderMarkdownText(doc, emailBody, { width: 495, baseColor: '#333333', baseFontSize: 10 });
        } else {
          doc.fontSize(10).fillColor('#999999').font('Helvetica-Oblique').text('(No content available)');
        }
       
        // Attachments section
        if (email.attachments && email.attachments.length > 0) {
          doc.moveDown(0.8);
          doc.fontSize(9).fillColor('#666666').font('Helvetica-Bold').text('Attachments:');
          email.attachments.forEach(att => {
            doc.fontSize(9).fillColor('#3498DB').font('Helvetica').text(
              `  • ${att.type || 'file'}`,
              { continued: false }
            );
          });
        }
       
        doc.moveDown(1);
      });
     
    } catch (error) {
      console.error("Error generating email PDF:", error);
      doc.fontSize(12).font('Helvetica').text('Error generating email transcript. Invalid format.');
    }
   
    doc.end();
  });
}

// Extract email body content from email JSON
function extractEmailBody(emailBodyJson) {
  try {
    // Email content can be in different formats
    if (!emailBodyJson) return null;

    // Handle AWS Connect email format: { contentType: "text/html|text/plain", messageContent: "..." }
    if (emailBodyJson.messageContent) {
      const content = emailBodyJson.messageContent;
      const contentType = emailBodyJson.contentType || '';

      // If it's HTML content, strip tags
      if (contentType.includes('html') || content.includes('<html') || content.includes('<div')) {
        return stripHtmlTags(content);
      }

      // Plain text - return as is
      return content;
    }

    // Check for plain text content
    if (emailBodyJson.PlainText) {
      return emailBodyJson.PlainText;
    }

    // Check for HTML content (strip tags)
    if (emailBodyJson.Html) {
      return stripHtmlTags(emailBodyJson.Html);
    }

    // Check for Content field
    if (emailBodyJson.Content) {
      return emailBodyJson.Content;
    }

    // If it's a string, check if it's HTML or plain text
    if (typeof emailBodyJson === 'string') {
      if (emailBodyJson.includes('<html') || emailBodyJson.includes('<div')) {
        return stripHtmlTags(emailBodyJson);
      }
      return emailBodyJson;
    }

    return JSON.stringify(emailBodyJson, null, 2);
  } catch (error) {
    console.log("Error extracting email body:", error);
    return null;
  }
}

// Strip HTML tags and decode entities
function stripHtmlTags(html) {
  if (!html || typeof html !== 'string') return '';

  return html
    // Remove style and script tags with their content
    .replace(/<style[^>]*>.*?<\/style>/gis, '')
    .replace(/<script[^>]*>.*?<\/script>/gis, '')
    // Remove HTML comments
    .replace(/<!--.*?-->/gs, '')
    // Convert <br> and <br/> to newlines before removing tags
    .replace(/<br\s*\/?>/gi, '\n')
    // Convert closing block tags to newlines
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n')
    // Remove all HTML tags
    .replace(/<[^>]+>/g, ' ')
    // Decode HTML entities
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    // Handle escape sequences - convert \n and \b to actual newlines
    .replace(/\\n/g, '\n')
    .replace(/\\b/g, '\n')
    // Clean up whitespace (but preserve newlines)
    .replace(/ +/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}
 
function extractDateParts(location) {
  const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
  const matches = location.match(regex);
  return matches?.length > 3
    ? { year: matches[1], month: matches[2], day: matches[3] }
    : { year: '', month: '', day: '' };
}
 
async function getBestKey(prefix, prefix1, bucketName, s3) {
  console.log("Searching S3 with prefix:", prefix);
  const cmd1 = new ListObjectsV2Command({ Bucket: bucketName, Prefix: prefix, MaxKeys: 5 });
  const result1 = await s3.send(cmd1);
 
  if (result1?.Contents?.length > 0) {
    console.log("Found with first prefix");
    return result1;
  }
 
  if (prefix1) {
    console.log("Searching S3 with alternate prefix:", prefix1);
    const cmd2 = new ListObjectsV2Command({ Bucket: bucketName, Prefix: prefix1, MaxKeys: 5 });
    const result2 = await s3.send(cmd2);
    console.log("Alternate prefix result:", result2?.Contents?.length || 0, "items");
    return result2;
  }
 
  console.log("No alternate prefix provided");
  return result1;
}
 
async function uploadPDFAndGetUrl(pdfBuffer, recordingId, s3, bucketName) {
  const key = `transcripts/pdf/${recordingId}.pdf`;
 
  try {
    const headCommand = new HeadObjectCommand({ Bucket: bucketName, Key: key });
    await s3.send(headCommand);
    console.log("PDF already exists, returning existing URL");
   
    const getCommand = new GetObjectCommand({ Bucket: bucketName, Key: key });
    return await getSignedUrl(s3, getCommand, { expiresIn: 3600 });
  } catch (error) {
    console.log("PDF not found, generating new one", error);
 
   
    const putCommand = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: pdfBuffer,
      ContentType: "application/pdf",
      ContentDisposition: `attachment; filename="transcript_${recordingId}.pdf"`
    });
   
    await s3.send(putCommand);
    console.log("PDF uploaded successfully");
   
    const getCommand = new GetObjectCommand({ Bucket: bucketName, Key: key });
    return await getSignedUrl(s3, getCommand, { expiresIn: 3600 });
  }
}

// Handle Connect EMAIL channel requests
async function handleEmailChannel({ userId, contactId, S3BucketName, s3Client, response, callback, requestParams }) {
  const emailThreadResponse = await getEmailThread(userId, contactId, S3BucketName, s3Client);
  console.log("Email thread response:", { count: emailThreadResponse.length });

  // Fetch email contents from S3
  const emailContents = await fetchEmailContents(emailThreadResponse, s3Client, S3BucketName);
  console.log("Fetched email contents:", emailContents.length);

  // Generate PDF with email thread
  const pdfBuffer = await generateEmailPDF(emailContents, emailThreadResponse, requestParams);
  console.log("PDF Buffer Length:", pdfBuffer?.length);

  // Upload PDF and get signed URL
  const pdfUrl = await uploadPDFAndGetUrl(pdfBuffer, contactId, s3Client, S3BucketName);
  console.log("PDF URL generated:", pdfUrl);

  response.statusCode = 200;
  response.headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload"
  };
  response.body = JSON.stringify({ url: pdfUrl });

  // Send audit event to SQS for email transcript download
  await sendAuditEventToSQS({
    userid: userId,
    timeNow: new Date().toISOString(),
    ContactId: contactId,
    eventType: requestParams.eventType,
    module: requestParams.module,
    subModule: requestParams.subModule,
    reason: requestParams.reason,
    createdBy: requestParams.createdBy,
    configName: requestParams.configName
  }, 'DownloadTranscript');

  return callback(null, response);
}

// Handle Omni EMAIL channel requests (threadId-based)
async function handleOmniEmailChannel({userId, threadId, conDB, s3Client, S3BucketName, response, callback, requestParams}) {
  try {
    console.log("Handling Omni Email for threadId:", threadId);

    // Fetch thread data from database
    const threadData = await getOmniEmailThread(threadId, conDB);
    console.log("Omni Email thread data fetched:", { activityCount: threadData.activities?.length });

    // Generate PDF from thread activities
    const pdfBuffer = await generateOmniEmailPDF(threadData, requestParams);
    console.log("Omni Email PDF Buffer Length:", pdfBuffer?.length);

    // Upload PDF and get signed URL
    const pdfUrl = await uploadPDFAndGetUrl(pdfBuffer, `omni-email-${threadId}`, s3Client, S3BucketName);
    console.log("Omni Email PDF URL generated:", pdfUrl);

    response.statusCode = 200;
    response.headers = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload"
    };
    response.body = JSON.stringify({ url: pdfUrl });

    // Send audit event to SQS for Omni email transcript download
    await sendAuditEventToSQS({
      userid: userId,
      timeNow: new Date().toISOString(),
      ContactId: requestParams.ContactId || threadId,
      eventType: requestParams.eventType,
      module: requestParams.module,
      subModule: requestParams.subModule,
      reason: requestParams.reason,
      createdBy: requestParams.createdBy,
      configName: requestParams.configName
    }, 'DownloadTranscript');

    return callback(null, response);
  } catch (error) {
    console.error("Error handling Omni Email:", error);
    response.statusCode = 500;
    response.body = JSON.stringify({ error: error.message });
    return callback(null, response);
  }
}

// Generate presigned URL for S3 object
async function preSignedURL(S3BucketName, key, s3Client) {
  const params = { Bucket: S3BucketName, Key: key };
  const command = new GetObjectCommand(params);
  return await getSignedUrl(s3Client, command);
}

// Fetch email contents from S3 for each email in thread
async function fetchEmailContents(emailThreadData, s3Client, bucketName) {
  const contentPromises = emailThreadData.map(async (email) => {
    if (!email.signedURL || email.error) {
      return { ...email, emailBody: null };
    }

    try {
      console.log("Fetching email content from signed URL");

      // Fetch using the pre-signed URL
      const response = await fetch(email.signedURL);
      console.log("Fetch response status:", response.status);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const bodyString = await response.text();
      const emailContent = JSON.parse(bodyString);

      return { ...email, emailBody: emailContent };
    } catch (error) {
      console.log("Error fetching email content:", error);
      return { ...email, emailBody: null };
    }
  });

  return await Promise.all(contentPromises);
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

    // Filter out any failed emails and sort by date (ascending - oldest first)
    const validEmails = processedEmails.filter(e => e && !e.error);
    validEmails.sort((a, b) => new Date(a.date) - new Date(b.date));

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

// Fetch Omni Email thread data from database
async function getOmniEmailThread(threadId, conDB) {
  try {
    const sqlQuery = `
      SELECT 
        t.ThreadId,
        t.ToEmail,
        t.FromEmail,
        t.Subject,
        t.DateTime,
        t.ParentThreadId,
        a.ActivityId,
        a.ActivityTime,
        a.TEXT,
        a.MessageText,
        a.Type,
        a.MessageId,
        a.AttachmentsUrl,
        a.OutlookMessageID,
        a.Attributes
      FROM Email_Thread t
      LEFT JOIN Email_Activity a ON t.ThreadId = a.ThreadId
      WHERE t.ThreadId = ? AND (a.InitiationMethod != 'TRANSFER' OR a.InitiationMethod IS NULL)
      ORDER BY a.ActivityTime ASC
    `;

    const result = await rds.getRecordFromRDS(conDB, sqlQuery, [threadId]);
    console.log("Omni Email query result count:", result?.length);

    if (!result || result.length === 0) {
      throw new Error(`No thread found for threadId: ${threadId}`);
    }

    // Build thread object from database results
    const threadData = {
      threadId: result[0].ThreadId,
      toEmail: result[0].ToEmail,
      fromEmail: result[0].FromEmail,
      subject: result[0].Subject,
      dateTime: result[0].DateTime,
      parentThreadId: result[0].ParentThreadId,
      activities: []
    };

    // Group activities
    result.forEach(row => {
      if (row.ActivityId) {
        // Parse Attributes to get email metadata
        let attributes = null;
        try {
          attributes = row.Attributes ? JSON.parse(row.Attributes) : null;
        } catch (e) {
          console.log("Error parsing Attributes:", e);
        }

        threadData.activities.push({
          activityId: row.ActivityId,
          activityTime: row.ActivityTime,
          text: row.TEXT,
          messageText: row.MessageText,
          type: row.Type,
          messageId: row.MessageId,
          attachmentsUrl: row.AttachmentsUrl,
          messageIdOutlook: row.OutlookMessageID,
          attributes: attributes
        });
      }
    });

    return threadData;
  } catch (error) {
    console.error("Error fetching Omni Email thread:", error);
    throw error;
  }
}

// Extract email metadata from activity attributes
function extractEmailMetadataFromActivity(activity) {
  const metadata = { fromEmail: 'N/A', toEmail: 'N/A', subject: 'N/A' };
  
  if (!activity.attributes) {
    return metadata;
  }
  
  // Extract from email
  metadata.fromEmail = extractFromEmail(activity.attributes);
  
  // Extract to email
  metadata.toEmail = extractToEmail(activity.attributes);
  
  // Extract subject
  metadata.subject = extractSubject(activity.attributes);
  
  return metadata;
}

// Extract from email from attributes
function extractFromEmail(attributes) {
  if (!attributes.from) {
    return 'N/A';
  }
  
  if (Array.isArray(attributes.from)) {
    return attributes.from[0] || 'N/A';
  }
  
  if (typeof attributes.from === 'string') {
    return attributes.from;
  }
  
  return 'N/A';
}

// Extract to email from attributes
function extractToEmail(attributes) {
  if (attributes.toAddresses && Array.isArray(attributes.toAddresses)) {
    return attributes.toAddresses[0] || 'N/A';
  }
  
  if (attributes.to && Array.isArray(attributes.to)) {
    return attributes.to[0] || 'N/A';
  }
  
  return 'N/A';
}

// Extract subject from attributes
function extractSubject(attributes) {
  if (!attributes.subject) {
    return 'N/A';
  }
  
  if (Array.isArray(attributes.subject)) {
    return attributes.subject[0] || 'N/A';
  }
  
  if (typeof attributes.subject === 'string') {
    return attributes.subject;
  }
  
  return 'N/A';
}

// Render email headers in PDF
function renderOmniEmailHeaders(doc, metadata, activityDate) {
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('From: ', 50, doc.y, { continued: true });
  doc.fontSize(10).fillColor('#000000').font('Helvetica').text(metadata.fromEmail);
  
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('To: ', 50, doc.y + 5, { continued: true });
  doc.fontSize(10).fillColor('#000000').font('Helvetica').text(metadata.toEmail);
  
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Subject: ', 50, doc.y + 5, { continued: true });
  doc.fontSize(10).fillColor('#000000').font('Helvetica').text(metadata.subject);
  
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Date: ', 50, doc.y + 5, { continued: true });
  doc.fontSize(10).fillColor('#000000').font('Helvetica').text(activityDate);
  
  doc.moveDown(1);
}

// Render email content in PDF
function renderOmniEmailContent(doc, activity) {
  let content = activity.text || '';
  
  if (content && content.trim().length > 0) {
    content = stripHtmlTags(content);
  }
  
  if (content && content.trim().length > 0) {
    renderMarkdownText(doc, content, { width: 495, baseColor: '#333333', baseFontSize: 10 });
  } else {
    doc.fontSize(10).fillColor('#999999').font('Helvetica-Oblique').text('(No content)');
  }
}

// Render email attachments in PDF
function renderOmniEmailAttachments(doc, activity) {
  if (!activity.attachmentsUrl || activity.attachmentsUrl === '[]') {
    return;
  }
  
  doc.moveDown(0.5);
  doc.fontSize(9).fillColor('#666666').font('Helvetica-Bold').text('Attachments:');
  
  try {
    const attachments = JSON.parse(activity.attachmentsUrl);
    if (Array.isArray(attachments) && attachments.length > 0) {
      attachments.forEach(att => {
        const attText = typeof att === 'string' ? att : (att.filename || 'attachment');
        doc.fontSize(9).fillColor('#3498DB').font('Helvetica').text(`  • ${attText}`);
      });
    }
  } catch (e) {
    console.log("Error parsing attachments:", e);
  }
}

// Render single activity in PDF
function renderOmniEmailActivity(doc, activity, index, totalActivities) {
  if (doc.y > 700) {
    doc.addPage();
  }
  
  const metadata = extractEmailMetadataFromActivity(activity);
  const activityDate = activity.activityTime 
    ? new Date(activity.activityTime).toLocaleString('en-GB')
    : 'N/A';
  
  renderOmniEmailHeaders(doc, metadata, activityDate);
  renderOmniEmailContent(doc, activity);
  renderOmniEmailAttachments(doc, activity);
  
  doc.moveDown(0.8);
  
  if (index < totalActivities - 1) {
    doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.8);
  }
}

// Render contact information header
function renderContactInfoHeader(doc, requestParams) {
  const contactPhone = requestParams.contactPhone || 'N/A';
  const contactDate = requestParams.contactDate || 'N/A';
  const agentName = requestParams.agentName || 'N/A';
  
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Contact: ', 50, doc.y, { continued: true });
  doc.fontSize(11).fillColor('#000000').font('Helvetica').text(contactPhone);
  
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Date & Time: ', 50, doc.y + 5, { continued: true });
  doc.fontSize(11).fillColor('#000000').font('Helvetica').text(contactDate);
  
  doc.fontSize(10).fillColor('#333333').font('Helvetica').text('Agent: ', 50, doc.y + 5, { continued: true });
  doc.fontSize(11).fillColor('#000000').font('Helvetica').text(agentName);
  
  doc.moveDown(1.5);
  doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
  doc.moveDown(1.5);
}

// Generate PDF for Omni Email thread
function generateOmniEmailPDF(threadData, requestParams = {}) {
  console.log("Generating Omni Email PDF for threadId:", threadData.threadId);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks = [];
   
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => {
      console.log("Omni Email PDF generation completed");
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', reject);
   
    try {
      doc.fontSize(20).fillColor('#333333').font('Helvetica-Bold').text(
        'Email Transcript',
        { align: 'center' }
      );
      doc.moveDown(1);
      doc.strokeColor('#cccccc').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);
      
      renderContactInfoHeader(doc, requestParams);
     
      if (threadData.activities && threadData.activities.length > 0) {
        threadData.activities.forEach((activity, index) => {
          renderOmniEmailActivity(doc, activity, index, threadData.activities.length);
        });
      } else {
        doc.fontSize(11).fillColor('#999999').font('Helvetica-Oblique').text('No messages in this thread.');
      }
     
    } catch (error) {
      console.error("Error generating Omni Email PDF:", error);
      doc.fontSize(12).font('Helvetica').text('Error generating email transcript.');
    }
   
    doc.end();
  });
}

const sendAuditEventToSQS = async (values, eventType) => {
  if (values.eventType && values.module) {
    const messageId = `${values.module}_${values.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const params = {
      MessageBody: JSON.stringify({
        UserId: values.userid,
        DateCreated: values.timeNow,
        Name: values.configName || null,
        ContactId: values.ContactId,
        EventType: values.eventType,
        Module: values.module,
        SubModule: values.subModule,
        Reason: values.reason,
        CreatedBy: values.createdBy
      }),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${values.module}_${values.subModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      await sqs.send(new SendMessageCommand(params));
      console.log(`Audit log sent to SQS for ${eventType}`);
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
