const rds = require('rds');
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const OAuth = require('rds/node_modules/oauth-1.0a');
const FormData = require('rds/node_modules/form-data');
const crypto = require('crypto');

exports.handler = async (event, context, callback) => {
  console.log({ event });
  const UserId = event.headers.userid || event.headers.Userid;
  let response = rds.response;

  try {
    const payload = JSON.parse(event.body);
    console.log('Received payload:', payload);

    const s3Client = await getSecretManagerClient(UserId);

    // Upload media and get media IDs
    const mediaIds = await uploadMediaToTwitter(payload.twitterUserId, payload.attachments, s3Client);
    console.log(mediaIds);

    // Modify the payload to include the media IDs instead of attachments
    payload.attachments = mediaIds;

    const {client, TwitterSQSUrl} = await getSQSClient(UserId);

    const params = {
      QueueUrl: TwitterSQSUrl,
      MessageBody: JSON.stringify(payload)
    };

    const command = new SendMessageCommand(params);
    const result = await client.send(command);
    console.log('Message sent to SQS:', result);
    
    response.statusCode = 200;
    response.body = JSON.stringify({
      message: 'Message sent to SQS successfully!',
      messageId: result.MessageId
    });
  } catch (error) {
    console.error('Error:', error);

    response.statusCode = 500;
    response.body = JSON.stringify({
      message: 'Internal Server Error',
      error: error.message
    });
  }
  callback(null, response);
};

async function uploadMediaToTwitter(twitterUserId, attachments, s3Client) {
  const { consumerKey, consumerSecret, accessToken, accessTokenSecret } = await getTwitterCredentials(twitterUserId, s3Client);
  console.log({ consumerKey, consumerSecret, accessToken, accessTokenSecret });

  const token = {
    key: accessToken,
    secret: accessTokenSecret
  };

  const oauth2 = OAuth({
    consumer: {
      key: consumerKey,
      secret: consumerSecret
    },
    signature_method: 'HMAC-SHA1',
    hash_function: (baseString, key) => crypto.createHmac('sha1', key).update(baseString).digest('base64')
  });
  
  const authHeader = oauth2.toHeader(oauth2.authorize({
    url: `https://upload.twitter.com/1.1/media/upload.json`,
    method: 'POST'
  }, token));

  const mediaIds = [];

  for (const attachment of attachments) {
    const formData = new FormData();
    formData.append('media', Buffer.from(attachment.content, 'base64'), {
      filename: attachment.filename,
      contentType: attachment.mimeType
    });

    console.log({formData});

    try {
      const response = await axios.post(`https://upload.twitter.com/1.1/media/upload.json`, formData, {
        headers: {
          ...authHeader,
          ...formData.getHeaders() // Automatically sets Content-Type with boundary
        }
      });
      console.log('Media uploaded successfully:', response.data);
      mediaIds.push(response.data.media_id_string);
    } catch (error) {
      console.error('Error uploading media to Twitter:', error.response ? error.response.data : error.message);
    }
  }

  return mediaIds;
}

async function getTwitterCredentials(twitterUserId, s3Client) {
  const secretName = `omningage/socialmedia/twitter/${twitterUserId}`;

  try {
    const command = new GetSecretValueCommand({ SecretId: secretName });
    const data = await s3Client.send(command);

    if ('SecretString' in data) {
      const secret = JSON.parse(data.SecretString);
      const { X_API_KEY, X_API_KEY_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET } = secret;
      return {
        consumerKey: X_API_KEY,
        consumerSecret: X_API_KEY_SECRET,
        accessToken: X_ACCESS_TOKEN,
        accessTokenSecret: X_ACCESS_TOKEN_SECRET
      };
    } else {
      throw new Error('SecretString not found in secret');
    }
  } catch (err) {
    console.error('Error retrieving secrets from Secrets Manager:', err);
    throw err;
  }
}

async function getSQSClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({ stsResponse });

    if (stsResponse?.stsResp) {
      const { stsResp, SecretData } = stsResponse;
      console.log({ stsResp });
      client = new SQSClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
      return {
        client,
        TwitterSQSUrl: SecretData.TwitterSQSUrl
      }
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new SQSClient({ region: stsResponse?.Region });
      return {
        client,
        TwitterSQSUrl: null
      }
    }
  } catch (error) {
    console.error("Error while creating SQS client", error);
    throw error;
  }
}

async function getSecretManagerClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({ stsResponse });

    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      client = new SecretsManagerClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
      console.log({ client });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new SecretsManagerClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while creating Secret Manager client!", error);
    throw new Error("Error while creating Secret Manager client: " + error.message);
  }
}