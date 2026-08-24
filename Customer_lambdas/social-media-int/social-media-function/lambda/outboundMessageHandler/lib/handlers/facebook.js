const { ConnectParticipantClient, GetAttachmentCommand } = require("@aws-sdk/client-connectparticipant");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const axios = require('socialmedia/node_modules/axios/dist/node/axios.cjs');
const mime = require('socialmedia/node_modules/mime-types');
const { saveMessageId } = require('../outboundHelper');
const connectparticipant = new ConnectParticipantClient();
const secretManager = new SecretsManagerClient();

const PATH = '/v19.0';
let pageToken = undefined;
let appSecret = undefined;


const handler = async (pageId, facebookId, token, message) => {
  if (message.Type === 'EVENT') {
    console.log('Ignoring event message', message);
    return;
  }

  if (pageToken === undefined || appSecret === undefined) {
    await getFacebookSecrets(pageId);
  }

  if (pageToken === null) {
    console.log('Page token not found');
  }

  const messageSent = await sendMessage(pageId, facebookId, token, message);
  if (messageSent) {
    await saveMessageId(message.Id, message.ContactId)
  }
};

const sendMessage = async (pageId, facebookId, token, message) => {
  console.log("Message received: ", message);
  if (message.Attachments && message.Attachments.length > 0) {
    return await handleAttachmentMessage(facebookId, token, message);
  }
  return await handleTextMessage(pageId, facebookId, message);
};

const getFacebookSecrets = async (pageID) => {
  try {
    const params = {
      SecretId: `omningage/socialmedia/facebook/${pageID}`
    }
    const command = new GetSecretValueCommand(params);
    const response = await secretManager.send(command);
    pageToken = JSON.parse(response.SecretString).ACCESS_TOKEN
    appSecret = JSON.parse(response.SecretString).APP_SECRET
  } catch (error) {
    console.log('error while fetching the secret data for facebook ', error);
    pageToken = null;
    appSecret = null;
  }
};

const handleTextMessage = async (pageId, recipientId, message) => {
  const url = `https://graph.facebook.com${PATH}/${pageId}/messages?access_token=${pageToken}`;
  const body = {
    recipient: {
      id: recipientId
    },
    messaging_type: "RESPONSE",
    message: {
      text: message.Content
    }
  };

  const headers = { 'Content-Type': 'application/json' };

  try {
    const response = await axios.post(url, body, { headers });
    console.log('Message sent successfully on Facebook:', response.data);
    return true;
  }
  catch (error) {
    console.log('Error sending Facebook message:', error.response.data);
    return false;
  }
};
const handleAttachmentMessage = async (facebookId, token, message) => {
  console.log("handling attachment ", message);
  const attachmentId = message.Attachments[0].AttachmentId;
  const type = mapContentTypeToType(message.Attachments[0].ContentType);
  console.log(type);
  try {
    const params = {
      AttachmentId: attachmentId,
      ConnectionToken: token /* required */
    };
    const command = new GetAttachmentCommand(params);
    let urlInfo = await connectparticipant.send(command);
    console.log("url received: ", urlInfo);

    const body = {
      recipient: {
        id: facebookId
      },
      message: {
        attachment: {
          type: type,
          payload: {
            url: urlInfo.Url,
            is_reusable: false
          }
        }
      }
    };
    const headers = { 'Content-Type': 'application/json' };

    console.log("body of the api: ", body);

    const url = `https://graph.facebook.com${PATH}/me/messages?access_token=${pageToken}`

    console.log({ url });

    const response = await axios.post(url, body, { headers });
    console.log(response.data);
    console.log('Send FB Attachment Message result', response.data);
    return response.data;
  }
  catch (error) {
    console.error('Error sending message facebook attachment:', error.response.data);
    throw error;
  }


}

function mapContentTypeToType(contentType) {
  const allowedFileTypes = ['csv', 'doc', 'docx', 'heic', 'jfif', 'jpeg', 'jpg', 'mov', 'mp4', 'pdf', 'png', 'ppt', 'pptx', 'rtf', 'txt', 'wav', 'xls', 'xlsx'];
  const extension = mime.extension(contentType);
  if (!extension || !allowedFileTypes.includes(extension)) {
    return 'unknown';
  }

  switch (extension) {
    case 'csv':
    case 'doc':
    case 'docx':
    case 'pdf':
    case 'ppt':
    case 'pptx':
    case 'rtf':
    case 'txt':
    case 'xls':
    case 'xlsx':
      return 'file';
    case 'jpeg':
    case 'jpg':
    case 'png':
    case 'heic':
    case 'jfif':
      return 'image';
    case 'mov':
    case 'mp4':
      return 'video';
    case 'wav':
      return 'audio';
    default:
      return 'unknown';
  }
}

module.exports = { handler };
