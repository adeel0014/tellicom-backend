const { ConnectParticipantClient, GetAttachmentCommand } = require("@aws-sdk/client-connectparticipant");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const axios = require('socialmedia/node_modules/axios/dist/node/axios.cjs');
const mime = require('socialmedia/node_modules/mime-types');
const { saveMessageId } = require('../outboundHelper');
const connectparticipant = new ConnectParticipantClient();
const secretManager = new SecretsManagerClient();


const PATH = '/v19.0';
let accessToken = undefined;
let phoneNoId = undefined;


const handler = async (phoneNumberId, toPhoneNumber, token, message) => {
  if (message.Type === 'EVENT') {
    console.log('Ignoring event message', message);

    return;
  }

  if (accessToken === undefined || phoneNoId === undefined) {
    await getWhatsAppSecrets(phoneNumberId);
  }

  if (accessToken === null) {
    console.log('WA_ACCESS_TOKEN not found in Secrets Manager');

  }

  if (phoneNoId === null) {
    console.log('WA_PHONE_NUMBER_ID not found in Secrets Manager');

  }

  const messageSent = await sendMessage(toPhoneNumber, token, message);
  if (messageSent) {
    await saveMessageId(message.Id, message.ContactId)
  }
};

const sendMessage = async (toPhoneNumber, token, message) => {
  console.log("message: ", message);
  if (message.Attachments && message.Attachments.length > 0) {
    return await handleAttachmentMessage(toPhoneNumber, token, message);
  }
  return await handleTextMessage(toPhoneNumber, message);
};

const getWhatsAppSecrets = async (phoneNumberId) => {
  try {
    const params = {
      SecretId: `omningage/socialmedia/whatsapp/${phoneNumberId}`
    }
    const command = new GetSecretValueCommand(params);
    let secretData = await secretManager.send(command);
    secretData = JSON.parse(secretData?.SecretString);
    console.log({secretData});
    
    accessToken = secretData?.WA_ACCESS_TOKEN;
    phoneNoId = secretData?.WA_PHONE_NUMBER_ID;
    
  } catch (error) {
    console.log('error while fetching the secret data for whatsapp ', error);
    accessToken = null;
    phoneNoId = null;
  }
};


const handleTextMessage = async (toPhoneNumber, message) => {
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toPhoneNumber,
    type: "text",
    text: {
      preview_url: true,
      body: message.Content
    },
  };

  const options = {
    url: `https://graph.facebook.com${PATH}/${phoneNoId}/messages`,
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    data: body
  };

  try {
    const response = await axios(options);
    console.log('Send WA Message result', response.data);

    // Assuming the response object contains the error property
    if (response.data.error !== undefined) {
      console.error('Error sending WA message', response.data);
      return false;
    }

    return true;
  }
  catch (error) {
    console.error('Error sending WA message', error.response.data);
    return false;
  }
}


const handleAttachmentMessage = async (toPhoneNumber, token, message) => {
  console.log("handling attachment ", message);
  const attachmentId = message.Attachments[0].AttachmentId;
  const type = mapContentTypeToType(message.Attachments[0].ContentType);
  console.log(type); // Output: image
  try {
    const params = {
      AttachmentId: attachmentId,
      /* required */
      ConnectionToken: token /* required */
    };
    const command = new GetAttachmentCommand(params);
    let urlInfo = await connectparticipant.send(command);
    console.log("url received: ", urlInfo);
    const body = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toPhoneNumber,
      type: type,
      [type]: {
        link: urlInfo.Url
      }
    };
    console.log("body of the api: ", body);
    const options = {
      url: `https://graph.facebook.com${PATH}/${phoneNoId}/messages`,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      data: body
    };

    const response = await axios(options);
    console.log('Send WA Message result', response.data);

    // Assuming the response object contains the error property
    if (response.data.error !== undefined) {
      console.error('Error sending WA message', response.data);
      return false;
    }

    return true;
  }
  catch (error) {
    console.error('Error sending WA message', error.response.data);
    return false;
  }
};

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
      return 'document';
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
