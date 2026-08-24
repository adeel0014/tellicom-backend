const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
const { ConnectClient, UpdateContactAttributesCommand } = require("@aws-sdk/client-connect");
const axios = require('socialmedia/node_modules/axios/dist/node/axios.cjs');
const OAuth = require('socialmedia/node_modules/oauth-1.0a');
const Joi = require('socialmedia/node_modules/joi');
const crypto = require('crypto');
const moment = require('socialmedia/node_modules/moment');
const socialmedia = require('socialmedia');

exports.handler = async (event, context, callback) => {
  console.log('Event:', event);
  let response = socialmedia.response;
  const InstanceId = process.env.InstanceId;

  // Iterate over each SQS message
  for (const record of event.Records) {
    try {
      const data = JSON.parse(record.body);
      
      // Validate the payload
      const schema = Joi.object({
        tweetId: Joi.string().required(),
        tweetReply: Joi.string().required().min(1).disallow(''),
        twitterUserId: Joi.string().required(),
        ContactId: Joi.string().required(),
        attachments: Joi.array().items(Joi.string()).optional() // Handle an array of attachments
      }).unknown(false);

      const { error, value } = schema.validate(data);
      if (error) {
        console.error("Invalid payload:", error.details);
        continue;
      }

      const { tweetReply, tweetId, twitterUserId, ContactId, attachments } = value;

      const postedTweetWithURL = await postTweet(tweetReply, tweetId, twitterUserId, attachments);
      console.log({postedTweetWithURL});
      await updateTaskContactToAddComment(ContactId, postedTweetWithURL, InstanceId, attachments || []);

    } catch (error) {
      console.error('Error processing SQS message:', error);
    }
  }

  response.statusCode = 200;
  response.body = JSON.stringify({
    message: 'Successfully processed SQS messages',
  });

  callback(null, response);
};

async function postTweet(tweetReply, tweetId, twitterUserId, mediaIds = []) {
  const { consumerKey, consumerSecret, accessToken, accessTokenSecret } = await getTwitterCredentials(twitterUserId);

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
    url: `https://api.twitter.com/2/tweets`,
    method: 'POST'
  }, token));

  const data = {
    text: tweetReply,
    reply: {
      in_reply_to_tweet_id: tweetId
    },
    media: mediaIds.length ? { media_ids: mediaIds } : undefined
  };

  try {
    const response = await axios.post(`https://api.twitter.com/2/tweets`, data, {
      headers: {
        Authorization: authHeader["Authorization"],
        'User-Agent': "v2CreateTweetJS",
        'Content-Type': "application/json",
        'Accept': "application/json"
      }
    });
    console.log('Tweet posted successfully:', response.data);
    return response.data?.data?.text;
  } catch (error) {
    if (error.response) {
      console.error('Error response from Twitter API:', error.response.data);
    } else if (error.request) {
      console.error('No response received from Twitter API:', error.request);
    } else {
      console.error('Error setting up the request to Twitter API:', error.message);
    }
    return null;
  }
}

async function getTwitterCredentials(twitterUserId) {
  const client = new SecretsManagerClient();
  const secretName = `omningage/socialmedia/twitter/${twitterUserId}`;

  try {
    const command = new GetSecretValueCommand({ SecretId: secretName });
    const data = await client.send(command);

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

async function updateTaskContactToAddComment(taskId, newComment, InstanceId, attachments) {
  try {
    const connectClient = new ConnectClient();
    const updateTaskParams = {
      InstanceId: InstanceId,
      InitialContactId: taskId,
      Attributes: {
        Comment: newComment,
        isReplyPosted: 'true',
        repliedOn: moment().format('YYYY-MM-DD HH:mm:ss'),
        attachments: JSON.stringify(attachments) // Convert array to JSON string
      }
    };

    console.log({updateTaskParams});

    const updateTaskCommand = new UpdateContactAttributesCommand(updateTaskParams);
    const response = await connectClient.send(updateTaskCommand);
    console.log({response});
    console.log("Task contact updated successfully in Amazon Connect");
  } catch (error) {
    console.error("Error updating task contact:", error);
  }
}