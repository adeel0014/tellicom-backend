const rds = require('rds');
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const URL_EXPIRATION_SECONDS = 300;


exports.handler = async (event, context, callback) => {
  console.log({ event });
  let data;
  let response = rds.response;
  try {
    data = await getUploadURL(event);
    console.log("DATAAAA: ", data);
    response.statusCode = 200;
    
  }
  catch (error) {
    console.log("in catch");
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    response.body = JSON.stringify(data);
    callback(null, response);
  }

};

const getUploadURL = async function(event) {
//it was used in v2 but it was deprecated in v3
  // let contentType = event.queryStringParameters.contentType;
  const Key = event.queryStringParameters.key;
  const client = new S3Client();
  console.log("CLIENT: ", client);
  const command = new PutObjectCommand({
    Bucket: process.env.uploadBucket,
    Key: Key,});
  console.log("COMMAND: ", command);
 
  
  
  const uploadURL = await getSignedUrl(client, command,{ expiresIn: URL_EXPIRATION_SECONDS });
  console.log("uploadURL: ", uploadURL);
  return JSON.stringify({
    uploadURL: uploadURL,
    Key
  });
};