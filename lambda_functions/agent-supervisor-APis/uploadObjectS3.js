const rds = require('rds');
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const URL_EXPIRATION_SECONDS = 300;


exports.handler = async (event,context,callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
  console.log({event});
  let data;
  let response = rds.response;
  try{
    const attachmentType = event.queryStringParameters?.attachmentType || '';
    if (attachmentType === 'internal-chat') {
      data = await getChatUploadURL(event);
    } else {
      data = await getUploadURL(event);
    }
    response.statusCode = 200;
    response.body = JSON.stringify(data);
    callback(null,response);
  }catch(error){
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null,response);
  }

};
const getUploadURL = async function(event) {
  try {
    const userId = event?.headers?.userid;
    let key = event?.queryStringParameters?.key;
    const conversationId = event?.queryStringParameters?.conversationId;
    
    if (!key) {
      throw new Error('key parameter is required');
    }
    
    const customerId = rds.decrypt(userId);
    let finalKey;
    if (conversationId && conversationId !== undefined && conversationId !== "null") {
      finalKey = `${customerId}/${conversationId}/${key}`;
    } else {
      finalKey = key;
    }
    const client = new S3Client();
    const command = new PutObjectCommand({
      Bucket: process.env.UploadBucket,
      Key: finalKey
    });
    const uploadURL = await getSignedUrl(client, command, { expiresIn: URL_EXPIRATION_SECONDS });
    console.log("uploadURL: ", uploadURL);
    return JSON.stringify({
      uploadURL: uploadURL,
      key: key
    });
  } catch (error) {
    console.error("Error in getUploadURL:", error);
    throw error;
  }
};

const getChatUploadURL = async function(event) {
  try {
    let key = event?.queryStringParameters?.key;
    const chatId = event?.queryStringParameters?.chatId;
    
    if (!key) {
      throw new Error('key parameter is required');
    }
    
    if (!chatId) {
      throw new Error('chatId is required for internal chat attachments');
    }
    
    const finalKey = `Omni-Chat/${chatId}/${key}`;
    
    const client = new S3Client();
    const command = new PutObjectCommand({
      Bucket: process.env.omniChatBucket,
      Key: finalKey
    });
    
    const uploadURL = await getSignedUrl(client, command, { expiresIn: URL_EXPIRATION_SECONDS });
    console.log("internal chat uploadURL: ", uploadURL);
    
    return JSON.stringify({
      uploadURL: uploadURL,
      key: key
    });
  } catch (error) {
    console.error("Error in getChatUploadURL:", error);
    throw error;
  }
};

