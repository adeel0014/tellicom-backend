const { ConnectClient, StartTaskContactCommand } = require('@aws-sdk/client-connect');
const { DynamoDBClient, GetItemCommand, PutItemCommand } = require("@aws-sdk/client-dynamodb");
const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
const axios = require('socialmedia/node_modules/axios/dist/node/axios.cjs');
const OAuth = require('socialmedia/node_modules/oauth-1.0a');
const crypto = require('crypto');
const socialmedia = require('socialmedia');
const moment = require('socialmedia/node_modules/moment');

const dynamoDB = new DynamoDBClient();

exports.handler = async (event, context, callback) => {
  console.log('Event:', event);
  let response = socialmedia.response;
  const twitterUserID = process.env.twitterUserID;

  try {
    const { mentions, ContactFlowId } = await fetchMentions(twitterUserID);
    const processedTweets = await getProcessedTweets();
    const newProcessedTweets = [];

    if (Array.isArray(mentions.data) && mentions.data.length) {
      for (const mention of mentions.data) {
        const tweetId = mention.id;
  
        if (processedTweets.includes(tweetId)) {
          console.log(`Tweet ID ${tweetId} already processed. Skipping...`);
          newProcessedTweets.push(tweetId);
          continue;
        }
  
        if (mention.author_id === twitterUserID) {
          console.log(`Tweet ID ${tweetId} is a self-mention. Skipping...`);
          newProcessedTweets.push(tweetId);
          continue;
        }
  
        try {
          await processMention(mention, mentions.includes, twitterUserID, ContactFlowId);
          newProcessedTweets.push(tweetId);
        } catch (error) {
          console.error(`Failed to process tweet ID ${tweetId}:`, error);
        }
      }
    }

    if (newProcessedTweets.length > 0) {
      await saveProcessedTweets(newProcessedTweets);
    }

    response.statusCode = 200;
    response.body = JSON.stringify({
      message: 'Mentions handled successfully!'
    });
  } catch (error) {
    console.log('ERROR in handler ', error);
    response.statusCode = 500;
    response.body = JSON.stringify({
      message: 'Internal Server Error',
      error: error.message
    });
  }
  callback(null, response);
};

async function processMention(mention, includes, twitterUserId, ContactFlowId) {
  console.log({ mention });
  const client = new ConnectClient();
  const dateTime = getCurrentDateTime();
  console.log({ dateTime });

  const author = includes.users.find(user => user.id === mention.author_id);
  const authorName = author ? author.name : 'Unknown Author';

  let attachments = {};
  if (mention?.attachments?.media_keys) {
    mention.attachments.media_keys.forEach(key => {
      const media = includes.media.find(m => m.media_key === key);
      if (media) {
        attachments[`attachment_${key}`] = {
          Type: 'URL',
          Value: media.url
        };
      }
    });
  }

  const references = JSON.stringify(attachments);

  const params = {
    InstanceId: process.env.InstanceId,
    ContactFlowId: ContactFlowId,
    Name: authorName,
    Description: mention.text,
    Attributes: {
      channel: 'TWITTER',
      from: 'System',
      InitiationMethod: 'INBOUND',
      isTwitterTask: 'true',
      tweetId: mention.id,
      twitterUserId: twitterUserId,
      authorUserName: author.username,
      taskName: authorName,
      description: mention.text,
      tweetPostedOn: mention.created_at,
      references: references,
      dateTime: dateTime
    },
  };

  const command = new StartTaskContactCommand(params);
  const data = await client.send(command);
  console.log(`Successfully created task for ${mention.id} :`, data);
}

async function fetchMentions(twitterUserID) {
  const { consumerKey, consumerSecret, accessToken, accessTokenSecret, ContactFlowId } = await getTwitterCredentials(twitterUserID);
  console.log({ consumerKey, consumerSecret, accessToken, accessTokenSecret, ContactFlowId });

  const token = {
    key: accessToken,
    secret: accessTokenSecret
  };

  const oauth = OAuth({
    consumer: {
      key: consumerKey,
      secret: consumerSecret
    },
    signature_method: 'HMAC-SHA1',
    hash_function: (baseString, key) => crypto.createHmac('sha1', key).update(baseString).digest('base64')
  });

  const { start_time, end_time } = getTimeRange(15);
  const url = `https://api.twitter.com/2/users/${twitterUserID}/mentions`;

  const requestData = {
    url: url,
    method: 'GET',
    params: {
      start_time,
      end_time,
      expansions: 'attachments.media_keys,author_id',
      'tweet.fields':'created_at',
      'user.fields': 'name,username',
      'media.fields': 'url'
    },
  };

  const queryString = Object.entries(requestData.params)
  .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
  .join('&');

  const completeURL = `${requestData.url}?${queryString}`;
  console.log({ completeURL });

  const authHeader = oauth.toHeader(oauth.authorize({ url: completeURL, method: 'GET' }, token));

  try {
    const response = await axios.get(completeURL, {
      headers: {
        Authorization: authHeader["Authorization"],
        'User-Agent': "v2FetchMentionsJS",
        'Content-Type': "application/json",
        'Accept': "application/json"
      }
    });
    const mentions = response.data;
    console.log('MENTIONS : ', JSON.stringify(mentions));
    return {
      mentions,
      ContactFlowId
    };
  } catch (error) {
    if (error.response) {
      console.error('Error response from Twitter API:', error.response.data);
    } else if (error.request) {
      console.error('No response received from Twitter API:', error.request);
    } else {
      console.error('Error setting up the request to Twitter API:', error.message);
    }
    throw error;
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
      const { X_API_KEY, X_API_KEY_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET, CONTACT_FLOW_ID } = secret;
      return {
        consumerKey: X_API_KEY,
        consumerSecret: X_API_KEY_SECRET,
        accessToken: X_ACCESS_TOKEN,
        accessTokenSecret: X_ACCESS_TOKEN_SECRET,
        ContactFlowId: CONTACT_FLOW_ID
      };
    } else {
      throw new Error('SecretString not found in secret');
    }
  } catch (err) {
    console.error('Error retrieving secrets from Secrets Manager:', err);
    throw err;
  }
}

async function getProcessedTweets() {
  const params = {
    TableName: "TwitterMentions",
    Key: { 'id': { S: 'processed_tweets' } }
  };

  try {
    const data = await dynamoDB.send(new GetItemCommand(params));
    return data?.Item?.tweetIds ? data.Item.tweetIds.SS : [];
  } catch (error) {
    console.error('Error checking DynamoDB:', error);
    throw error;
  }
}

async function saveProcessedTweets(tweetIds) {
  const putParams = {
    TableName: "TwitterMentions",
    Item: {
      'id': { S: 'processed_tweets' },
      'tweetIds': { SS: tweetIds }
    }
  };

  try {
    await dynamoDB.send(new PutItemCommand(putParams));
    console.log(`Processed tweets saved to DynamoDB.`);
  } catch (error) {
    console.error('Error saving new processed tweets to DynamoDB:', error);
    throw error;
  }
}

function getCurrentDateTime() {
  return moment().format('YYYY-MM-DD HH:mm:ss');
}

function getTimeRange(timeDifferenceInMinutes) {
  const endTime = moment().utc();
  const startTime = endTime.clone().subtract(Number(timeDifferenceInMinutes) + 1, 'minutes');

  return {
    start_time: startTime.toISOString(true),
    end_time: endTime.toISOString(true)
  };
}