const { ConnectParticipantClient, StartAttachmentUploadCommand, CompleteAttachmentUploadCommand } = require("@aws-sdk/client-connectparticipant");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const axios = require('socialmedia/node_modules/axios/dist/node/axios.cjs');
const crypto = require('crypto');
const inboundHelper = require('../inboundHelper');
const CHANNEL_TYPE = 'FACEBOOK';
const mime = require('socialmedia/node_modules/mime-types');
const secretManager = new SecretsManagerClient();
const connectParticipant = new ConnectParticipantClient();

const handler = async (messagePayloadString) => {
  console.log('Facebook message handler');
  const messagePayload = JSON.parse(messagePayloadString);
  console.log('messagePayload.object:', messagePayload);
  await processMessagePayload(messagePayload);
};

const processMessagePayload = async (messagePayload) => {
  console.log('processFacebookMessagePayload');
  const vendorIdParticipantMap = await collectParticipants(messagePayload);
  console.log('vendor id participant map', vendorIdParticipantMap);
  await processAllMessages(messagePayload, vendorIdParticipantMap);
};

async function collectParticipants(messagePayload) {
  const vendorIdParticipantMap = {};
  for (const entry of messagePayload.entry) {
    if (!entry.messaging) {
      console.log('Facebook "standby" webhook event is not supported.  Unsubscribe from this webhook event to reduce traffic.');
      continue;
    }
    await processEntryForParticipants(entry, vendorIdParticipantMap);
  }
  return vendorIdParticipantMap;
}

async function processEntryForParticipants(entry, vendorIdParticipantMap) {
  for (const messaging of entry.messaging) {
    const consumerId = await getconsumerId(messaging);
    
    if (!messaging.message) {
      await handleStatusEvent(messaging, consumerId);
      continue;
    }
    
    await createAndMapParticipant(messaging, consumerId, vendorIdParticipantMap);
  }
}

async function handleStatusEvent(messaging, consumerId) {
  console.log('Facebook read/deliver webhook event received');
  const messageDelivery = messaging.delivery ? 'delivered' : null;
  const status = messaging.read ? 'read' : messageDelivery;

  if (!status) return;
  
  console.log('read or delivered event received', status);
  const participantObj = {
    channel: CHANNEL_TYPE,
    vendorId: messaging.sender.id,
    consumerId,
    displayName: null,
    email: null,
    orgId: orgID
  };
  const participant = await inboundHelper.getOrCreateParticipant(contactFlowID, participantObj, true);
  if (participant) {
    await inboundHelper.sendReadOrDeliveredEvent(participant, status, participant.contactId);
  }
}

async function createAndMapParticipant(messaging, consumerId, vendorIdParticipantMap) {
  const vendorId = await getVendorId(messaging);
  console.log("Message: ", messaging);
  
  const userinfo = await getUserDetails(messaging.message.mid, consumerId);
  console.log("displayName: ", userinfo.from.name);
  console.log("displayemail: ", userinfo.from.email);
  
  const participantObj = {
    channel: CHANNEL_TYPE,
    vendorId,
    consumerId,
    displayName: userinfo.from.name,
    email: userinfo.from.email,
    orgId: orgID
  };
  const participant = await inboundHelper.getOrCreateParticipant(contactFlowID, participantObj);
  vendorIdParticipantMap[vendorId] = participant;
}

async function processAllMessages(messagePayload, vendorIdParticipantMap) {
  for (const entry of messagePayload.entry) {
    console.log('Entry', entry);
    await processEntryMessages(entry, vendorIdParticipantMap);
  }
}

async function processEntryMessages(entry, vendorIdParticipantMap) {
  for (const messaging of entry.messaging) {
    const vendorId = await getVendorId(messaging);
    const consumerId = await getconsumerId(messaging);
    const participant = vendorIdParticipantMap[vendorId];
    
    console.log('Message', messaging.message);
    console.log('Message', JSON.stringify(messaging.message));
    console.log('Participant', participant);
    
    await processMessage(messaging.message, participant, consumerId);
  }
}

const processMessage = async (message, participant, pageID) => {
  if (!message) {
    console.log('Undefined message');
    return;
  }

  if (message.is_echo) {
    console.log('Facebook "message_echoes" webhook event is not supported.  Unsubscribe from this webhook event to reduce traffic.');
    return;
  }

  if (message.text !== undefined) {
    await inboundHelper.sendMessage(participant, message.text);
  } else if (message.attachments !== undefined) {
    await handleAttachments(message.attachments, participant, pageID);
  } else {
    console.log('Unsupported message detected.', message);
  }
};

async function handleAttachments(attachments, participant, pageID) {
  console.log('Attachments found', attachments);
  for (const attachment of attachments) {
    const attachmentMessage = await processAttachment(attachment, participant, pageID);
    if (attachmentMessage) {
      await inboundHelper.sendMessage(participant, attachmentMessage);
    }
  }
}

async function processAttachment(attachment, participant, pageID) {
  const url = extractAttachmentUrl(attachment);
  if (!url) {
    return `User sent ${attachment.type} file - unsupported`;
  }
  
  const invalidAttachment = await sendAttachment(url, participant, pageID);
  return invalidAttachment || null;
}

function extractAttachmentUrl(attachment) {
  const supportedTypes = ['image', 'video', 'audio', 'file'];
  if (supportedTypes.includes(attachment.type)) {
    return attachment.payload.url;
  }
  console.log(`Facebook attachment type "${attachment.type}" not supported.`);
  return null;
}

const getVendorId = async (messaging) => {
  return messaging.sender.id;
};
const getconsumerId = async (messaging) => {
  return messaging.recipient.id;
};
let appSecret;
let contactFlowID;
let orgID;
const validateRequest = async (request) => {
  const { entry: [{ id: pageID }] } = JSON.parse(request.body); 
  
  await getFacebookSecrets(pageID);

  if (appSecret === null) {
    console.log('FB Secret not found.  Cannot process record.');
    return false;
  }
  const signature = request.headers['X-Hub-Signature'];
  console.log("signature: ", signature);

  if (signature === undefined) {
    console.log('No signature found.  Request invalid.');
    return false;
  }
  const requestHash = signature.split('=')[1];

  const payloadHash = crypto
    .createHmac('sha1', appSecret)
    .update(request.body)
    .digest('hex');

  if (requestHash === payloadHash) {
    console.log('Facebook Request Validation - Hash match');
    return true;
  }
  else {
    console.log('Facebook Request Validation - Hash does not match');
    return false;
  }
};

const getFacebookSecrets = async (pageId) => {
  try {
    const params = {
      SecretId: `omningage/socialmedia/facebook/${pageId}`
    }
    const command = new GetSecretValueCommand(params);
    let secretData = await secretManager.send(command);
    secretData = JSON.parse(secretData?.SecretString);
    console.log({ secretData });

    appSecret = secretData?.APP_SECRET;
    contactFlowID = secretData?.CONTACT_FLOW_ID;
    orgID = secretData.FACEBOOK_ORGANIZATION
  } catch (error) {
    console.log('error while fetching the secret data for facebook ', error);
    appSecret = null;
    contactFlowID = null;
    orgID = null;
  }
};
async function getUserDetails(messageId, pageId) {
  console.log('get user detail for messageId', messageId);
  const params = {
    SecretId: `omningage/socialmedia/facebook/${pageId}`
  }
  try {
    const command = new GetSecretValueCommand(params);
    const response = await secretManager.send(command);
    console.log("response: ", response);
    const accessToken = JSON.parse(response.SecretString).ACCESS_TOKEN;
    const promise = await axios.get(`https://graph.facebook.com/${messageId}?fields=from&access_token=${accessToken}`);
    const responseData = promise.data;
    console.log('Total response: ', responseData, ' Name from message id ', responseData.from.name);
    return responseData;
  }
  catch (err) {
    console.log("error occurred while fetching user info: ", err);
    return "Unknown";
  }
}
const startattachment = async (fileUrl, participant, attachmentDetails, accessToken) => {

  console.log("url sent: ", fileUrl);
  try {
    const unixTimestamp = Math.floor(Date.now() / 1000);
    console.log("timestamp ", unixTimestamp);
    const fileContents = await getFbMedia(fileUrl, accessToken);
    const type = mime.lookup(attachmentDetails.extension);
    const attachmentName = `${unixTimestamp}-facebook-attachment.${attachmentDetails.extension}`;
    const params = {
      ContentType: type,
      AttachmentSizeInBytes: Number(attachmentDetails.size),
      AttachmentName: attachmentName,
      ConnectionToken: participant.connectionCredentials.token
    };
    console.log("params:::: ", params);
    const startCmd = new StartAttachmentUploadCommand(params);
    const attachResponse = await connectParticipant.send(startCmd);
    console.log("attachResponse: ", attachResponse);
    const filePostingResponse = await axios.put(attachResponse.UploadMetadata.Url, fileContents, {
      headers: attachResponse.UploadMetadata.HeadersToInclude
    });
    console.log(filePostingResponse.status);
    const completeCmd = new CompleteAttachmentUploadCommand({
      AttachmentIds: [attachResponse.AttachmentId],
      ConnectionToken: participant.connectionCredentials.token
    });
    const verificationResponse = await connectParticipant.send(completeCmd);
    console.log("Verification Response");
    console.log(verificationResponse);
    return attachResponse.AttachmentId;
  }
  catch (error) {
    console.log("Error while creating or uploading attachment");
    console.log(error);
  }
}
async function getFbMedia(url, token) {
  try {
    const response = await axios({
      method: 'GET',
      url: url,
      responseType: 'stream',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    console.log("successfully download");
    return response.data;
  }
  catch (error) {
    console.log("Error while downloading media");
    console.log(error);
    throw error;
  }
}
const sendAttachment = async (url, participant, pageID) => {
  console.log("message in attachment, url received: ", url);
  const params = {
    SecretId: `omningage/socialmedia/facebook/${pageID}`
  }
  const command = new GetSecretValueCommand(params);
  const response = await secretManager.send(command);
  const accessToken = JSON.parse(response.SecretString).ACCESS_TOKEN;
  console.log("accessToken", accessToken);
  const attachmentDetails = await analyzeAttachment(url, accessToken);
  console.log("Attachment Details: ", attachmentDetails);
  const allowedFileTypes = ['csv', 'doc', 'docx', 'heic', 'jfif', 'jpeg', 'jpg', 'mov', 'mp4', 'pdf', 'png', 'ppt', 'pptx', 'rtf', 'txt', 'xls', 'xlsx'];
  if (attachmentDetails && attachmentDetails.size > 20971520) {
    if(attachmentDetails.mime_type == 'gif'){
      return `User sent video file - unsupported`;
    }
    if(attachmentDetails.mime_type == 'webp'){
      return `User sent sticker file - unsupported`;
    }
    return "User sent a file bigger than 20MB  - unsupported";
  }
  if (attachmentDetails && !allowedFileTypes.includes(attachmentDetails.extension)) {
    return `User sent ${attachmentDetails.mime_type} file - unsupported`;
  }
  console.log("Valid attachment type");
  await startattachment(url, participant, attachmentDetails, accessToken);
  return false;
};
async function analyzeAttachment(attachmentUrl, token) {
  try {
    const response = await axios({
      method: 'GET',
      url: attachmentUrl,
      responseType: 'arraybuffer', // Ensure binary data
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    console.log("response of type:", response.data);

    // Determine size
    const sizeInBytes = response.data.length;

    // Determine extension
    const contentType = response.headers['content-type'];
    const extension = mime.extension(contentType);

    return {
      size: sizeInBytes,
      extension: extension || 'unknown',
      mime_type: extension
    };
  }
  catch (error) {
    console.log("Error while analyzing attachment:", error);
    throw error;
  }
}



module.exports = { handler, validateRequest };
