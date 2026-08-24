const { ConnectParticipantClient, StartAttachmentUploadCommand, CompleteAttachmentUploadCommand } = require("@aws-sdk/client-connectparticipant");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const axios = require('socialmedia/node_modules/axios/dist/node/axios.cjs');
const crypto = require('crypto');
const inboundHelper = require('../inboundHelper');
const CHANNEL_TYPE = 'WHATSAPP';
const mime = require('socialmedia/node_modules/mime-types');
const secretManager = new SecretsManagerClient();
const connectParticipant = new ConnectParticipantClient();


const handler = async (messagePayloadString) => {
  console.log("WhatsApp message handler");
  const messagePayload = JSON.parse(messagePayloadString);
  console.log('messagePayload.object:', messagePayload.object);
  await processWhatsAppMessagePayload(messagePayload);
};


const processWhatsAppMessagePayload = async (messagePayload) => {
  console.log('processWhatsAppMessagePayload');
  const vendorIdParticipantMap = {};
  
  for (const entry of messagePayload.entry) {
    console.log('Entry', entry);
    console.log('Entry stringify', JSON.stringify(entry));
    await processEntryChanges(entry, vendorIdParticipantMap);
  }
};

async function processEntryChanges(entry, vendorIdParticipantMap) {
  for (const change of entry.changes) {
    const displayName = change.value?.contacts?.[0]?.profile?.name ?? "Unknown";
    const consumerId = await getWhatsappConsumerId(change.value.metadata);
    
    if (!change.value.messages) {
      await handleStatusEvent(change, consumerId, displayName);
      continue;
    }
    
    await processChangeMessages(change, consumerId, displayName, vendorIdParticipantMap);
  }
}

async function handleStatusEvent(change, consumerId, displayName) {
  console.log('Sending WhatsApp event to connect participant');
  const statuses = change.value?.statuses;
  
  if (!statuses || statuses.length === 0) return;
  
  const { status, recipient_id } = statuses[0];
  const normalizedStatus = status?.toLowerCase();
  
  if (normalizedStatus === 'delivered' || normalizedStatus === 'read') {
    console.log('read or delivered event received', status);
    const participantObj = {
      channel: CHANNEL_TYPE,
      vendorId: recipient_id,
      consumerId,
      displayName,
      email: null,
      orgId: orgID
    };
    const participant = await inboundHelper.getOrCreateParticipant(contactFlowID, participantObj, true);
    if (participant) {
      await inboundHelper.sendReadOrDeliveredEvent(participant, status, participant.contactId);
    }
  }
}

async function processChangeMessages(change, consumerId, displayName, vendorIdParticipantMap) {
  for (const [, messageContent] of Object.entries(change.value.messages)) {
    const vendorId = await getWhatsAppVendorId(messageContent);
    const participantObj = {
      channel: CHANNEL_TYPE,
      vendorId,
      consumerId,
      displayName,
      email: null,
      orgId: orgID
    };
    const participant = await inboundHelper.getOrCreateParticipant(contactFlowID, participantObj);
    vendorIdParticipantMap[vendorId] = participant;
    await processWhatsAppMessage(messageContent, participant, consumerId);
  }
}

const processWhatsAppMessage = async (message, participant, phoneNumberId) => {
  console.log("processMessage message: ", message)

  if (message === undefined) {
    console.log('Undefined message');
    return;
  }
  let messageToSend = false;
  let invalidAttachment;
  switch (message.type) {
    // Media types from https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages#media-object
    case 'audio':
      messageToSend = `User sent an audio message - unsupported`;
      break
    case 'button':
      messageToSend = `User sent button - unsupported`;
      break
    case 'context':
      messageToSend = `User sent context - unsupported`;
      break
    case 'interactive':
      messageToSend = `User sent an interactive message - unsupported `;
      break
    case 'sticker':
      messageToSend = `User sent a sticker - unsupported`;
      break
    case 'template':
      messageToSend = `User sent a template  - unsupported`;
      break
      //Supported types
    case 'document':
      invalidAttachment = await sendAttachment(message.document.id, participant, phoneNumberId);
      if (invalidAttachment) {
        messageToSend = invalidAttachment;
      }
      break
    case 'image':
      invalidAttachment = await sendAttachment(message.image.id, participant, phoneNumberId);
      if (message.image.caption) {
        messageToSend = message.image.caption;
      }
      if (invalidAttachment) {
        messageToSend = invalidAttachment;
      }
      break
    case 'location':
      messageToSend = `LocationFromOmningage latitude= ${JSON.stringify(message.location.latitude)} longitude= ${JSON.stringify(message.location.longitude)}`;
      break
    case 'reaction':
      messageToSend = `User reacted with emoji: ${message.reaction.emoji}`;
      break
      // Support regular text based message
    case 'text':
      messageToSend = message.text.body;
      break;
    default:
      console.log(
        `WhatsApp message type "${message.type}" not supported.`
      );
      messageToSend = `User sent ${message.type} file - unsupported`;

  };
  if (messageToSend) {
    await inboundHelper.sendMessage(participant, messageToSend);
  }
}

const getWhatsAppVendorId = async (message) => {
  return message.from;
};
const getWhatsappConsumerId = async (message) => {
  return message.phone_number_id;
};

function extractPhoneNumberId(data) {
  try {
    const phoneNumberId = data?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
    if (!phoneNumberId) {
      throw new Error("phone_number_id not found");
    }
    return phoneNumberId;
  } catch (error) {
    console.error("Error extracting phone_number_id:", error.message);
    return null;
  }
};

let appSecret;
let contactFlowID;
let orgID;
const validateRequest = async (request) => {
  console.log("request received: ", request, "and app secret = ", appSecret);
  let whatsAppPhoneNumberId = extractPhoneNumberId(JSON.parse(request.body));
  console.log({whatsAppPhoneNumberId});
  await getWhatsAppSecrets(whatsAppPhoneNumberId);
  console.log({ appSecret });

  if (appSecret === null) {
    console.log('App Secret not found. Cannot process record.');
    return false;
  }
  const signature = request.headers['X-Hub-Signature-256'];
  console.log("signature: ", signature);

  if (signature === undefined) {
    console.log('No signature found.  Request invalid.');
    return false;
  }

  const requestHash = signature.split('=')[1];
  console.log("request body: ", request.body);
  const payloadHash = crypto
    .createHmac('sha256', appSecret)
    .update(request.body)
    .digest('hex');
  console.log({ payloadHash });
  console.log({ requestHash });
  if (requestHash === payloadHash) {
    console.log('WhatsApp Request Validation - Hash match');
    return true;
  }
  else {
    console.log('WhatsApp Request Validation - Hash does not match');
    return false;
  }
};

const getWhatsAppSecrets = async (whatsappNumberId) => {
  try {
    const params = {
      SecretId: `omningage/socialmedia/whatsapp/${whatsappNumberId}`
    }
    console.log({ params });
    const command = new GetSecretValueCommand(params);
    let secretData = await secretManager.send(command);
    secretData = JSON.parse(secretData?.SecretString);
    console.log({secretData});
    
    appSecret = secretData?.WA_APP_SECRET;
    contactFlowID = secretData?.CONTACT_FLOW_ID;
    orgID = secretData?.WA_ORGANIZATION;
    
  } catch (error) {
    console.log('error while fetching the secret data for whatsapp ', error);
    appSecret = null;
    contactFlowID = null;
    orgID = null;
  }
};
const sendAttachment = async (message, participant, phoneNumberId) => {
  console.log("message in attachment");
  const params = {
    SecretId: `omningage/socialmedia/whatsapp/${phoneNumberId}`
  }
  const command = new GetSecretValueCommand(params);
  const response = await secretManager.send(command);
  const accessToken = JSON.parse(response.SecretString).WA_ACCESS_TOKEN;
  console.log("accessToken", accessToken);
  let attachmentDetails = await getData(message, accessToken);
  console.log("attachmentDetails", attachmentDetails);
  const allowedFileTypes = ['csv', 'doc', 'docx', 'heic', 'jfif', 'jpeg', 'jpg', 'mov', 'mp4', 'pdf', 'png', 'ppt', 'pptx', 'rtf', 'txt', 'xls', 'xlsx'];
  const ext = mime.extension(attachmentDetails.mime_type);
  console.log("extension: ", ext);
  if (attachmentDetails && attachmentDetails.file_size > 20971520) {
    return "User sent a file bigger than 20MB  - unsupported";
  }
  if (attachmentDetails && !allowedFileTypes.includes(ext)) {
    return `User sent ${attachmentDetails.mime_type} file - unsupported`;
  }
  console.log("Valid attachment type");


  await startattachment(attachmentDetails, participant, ext, accessToken);
  return false;
};
const getData = async (mediaId, accessToken) => {
  const MEDIA_ID = mediaId;
  const url = `https://graph.facebook.com/v19.0/${MEDIA_ID}/`;
  try {
    const response = await axios.get(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });
    console.log('GET request successful');
    console.log('Response data:', response.data);
    return response.data;
  }
  catch (error) {
    console.error('Error:', error.response.data);
    return null;
  }
}

const startattachment = async (att, participant, ext, accessToken) => {

  const fileUrl = att.url;
  console.log("url sent: ", fileUrl);
  try {
    const fileContents = await getWhatsMedia(fileUrl, accessToken);
    const attachmentName = `${att.id}-whatsapp-attachment.${ext}`;
    const params = {
      ContentType: att.mime_type,
      AttachmentSizeInBytes: Number(att.file_size),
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

async function getWhatsMedia(url, whatsToken) {
  try {
    const response = await axios({
      method: 'GET',
      url: url,
      responseType: 'stream',
      headers: {
        'Authorization': `Bearer ${whatsToken}`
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

module.exports = { handler, validateRequest };
