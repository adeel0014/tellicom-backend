const { ConnectParticipantClient, CreateParticipantConnectionCommand, 
        SendMessageCommand, SendEventCommand } = require("@aws-sdk/client-connectparticipant");
const { ConnectClient, StartContactStreamingCommand, StartChatContactCommand } = require("@aws-sdk/client-connect");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand, QueryCommand, PutCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
console.log("referenced successfully in index file");
const connect = new ConnectClient();
const connectParticipant = new ConnectParticipantClient();
const baseClient  = new DynamoDBClient();
const ddb = DynamoDBDocumentClient.from(baseClient);

const ACKNOWLEDGED_EVENT_CONTENT_TYPE =
  'application/vnd.amazonaws.connect.event.connection.acknowledged';
const TYPING_EVENT_CONTENT_TYPE =
  'application/vnd.amazonaws.connect.event.typing';

const {
  CONTACT_TABLE,
  AMAZON_CONNECT_ARN,
  DIGITAL_OUTBOUND_SNS_TOPIC,
  SMS_OUTBOUND_SNS_TOPIC,
  VENDOR_ID_CHANNEL_INDEX_NAME,
} = process.env;

const channelSNSTopicMap = {
  SMS: SMS_OUTBOUND_SNS_TOPIC,
  FB: DIGITAL_OUTBOUND_SNS_TOPIC,
  WHATSAPP: DIGITAL_OUTBOUND_SNS_TOPIC,
  default: DIGITAL_OUTBOUND_SNS_TOPIC,
};

////////////////////
// Public Methods //
////////////////////
const getOrCreateParticipant = async (contactFlowID, participantObj, isEvent = false) => {
  const {channel, vendorId, consumerId, displayName, email, orgId} = participantObj;
  const existingParticipant = await checkForExistingParticipant(
    channel,
    vendorId
  );

  // Condition to check 1/ there is an existing chat AND 2/ The chat has not completed (indicated by no S3 transcript) AND 3/ Chat is less than 24 hours old
  if (
    existingParticipant !== null //&&
    //getCurrentTime() - existingParticipant.datetime < parseInt(SESSION_DURATION)
  ) {
    console.log('Existing participant', existingParticipant);

    if (existingParticipant.connectionCredentials === undefined) {
      const connectionCreds = await createParticipantConnection(
        existingParticipant.ParticipantToken
      );

      existingParticipant.connectionCredentials = connectionCreds;

      // Production improvement: Update database with connection credentials
    }
    return existingParticipant;
  }

  if (isEvent) {
    // as this is an incoming read/deliver event and if the chat is ended already, we won't create a new participant 
    return null;
  }

  console.log('creating participant', { channel, vendorId });


  // If any of the above condition is not met, new chat contact is connected but could be linked together through previous/next/current contact Ids
  const newParticipantObj = {channel, vendorId, consumerId, existingParticipant, displayName, email, contactFlowID, orgID: orgId};
  const participant = await addNewParticipant(newParticipantObj);
  console.log('finished creating participant', { channel, vendorId });



  return participant;
};

const sendMessage = async (participant, message) => {
  let messageToSend = '';
  if (process.env.PII_DETECTION_TYPES) {
    messageToSend = await redact.redactPII(message);
    console.log(`redactPII returned: ${messageToSend}`);

  }
  else {
    messageToSend = message;
  }

  const params = {
    ConnectionToken: participant.connectionCredentials.token,
    Content: messageToSend,
    ContentType: 'text/plain',
  };
  console.log('Send message params', params);

  const command = new SendMessageCommand(params);
  const result = await connectParticipant.send(command);
  console.log('Send message result', result);

};

async function getMessageId(docClient, contactId) {
  try {
    const params = {
      TableName: process.env.CONTACT_TABLE,
      Key: {
        'contactId': contactId,
      },
      ConsistentRead: true,
    };
    console.log(params);
    const command = new GetCommand(params);
    let obj = await docClient.send(command);
    console.log({ obj });
    return obj?.Item.messageId;
  } catch (error) {
    console.log('error while getting message ID from dynamo ', error);
  }
}

const sendAttachment = async (participant, url) => {
  const params = {
    ConnectionToken: participant.connectionCredentials.token,
    Content: message,
    ContentType: 'text/plain',
  };
  console.log('Send message params', params);
  const command = new SendMessageCommand(params);
  const result = await connectParticipant.send(command);
  console.log('Send message result', result);
};

const sendAcknowledgedEvent = async (participant) => {
  await sendEvent(participant, ACKNOWLEDGED_EVENT_CONTENT_TYPE, null);
};

const sendTypingEvent = async (participant) => {
  await sendEvent(participant, TYPING_EVENT_CONTENT_TYPE, null);
};

const sendReadOrDeliveredEvent = async (participant, status, contactId) => {
  const messageId = await getMessageId(ddb, contactId)
  await sendEvent(participant, 'application/vnd.amazonaws.connect.event.message.' + status, messageId);
};

/////////////////////
// Private Methods //
/////////////////////
const startContactStreaming = async (channel, participant) => {
  const snsTopic =
    channelSNSTopicMap[channel] !== undefined ?
    channelSNSTopicMap[channel] :
    channelSNSTopicMap.default;

  const streamingParams = {
    InstanceId: getConnectInstanceId(AMAZON_CONNECT_ARN),
    ContactId: participant.contactId,
    ChatStreamingConfiguration: {
      StreamingEndpointArn: snsTopic
    },
  };

  // Production improvement: error handling
  console.log('Start Contact Streaming params', streamingParams);
  const command = new StartContactStreamingCommand(streamingParams);
  const streamingResult = await connect.send(command);
  console.log('Start Contact Streaming Result', streamingResult);


};

const checkForExistingParticipant = async (channel, vendorId) => {
  const params = {
    TableName: CONTACT_TABLE,
    IndexName: VENDOR_ID_CHANNEL_INDEX_NAME,
    KeyConditionExpression: 'vendorId = :vendorId and channel = :channel',
    ExpressionAttributeValues: {
      ':vendorId': vendorId,
      ':channel': channel,
    },
  };
  console.log('Check existing participant params', params);
  const command = new QueryCommand(params);
  const result = await ddb.send(command);
  console.log('Check existing participant result', result);


  if (
    result.Items === undefined ||
    result.Items === null ||
    result.Items.length === 0
  ) {
    console.log('Existing participant not found');
    return null;
  }

  console.log('Existing participant found', result.Items[0]);
  return result.Items[0];
};

const addNewParticipant = async (newParticipantObj) => {
  const {channel, vendorId, consumerId, existingParticipant, displayName, email, contactFlowID, orgID} = newParticipantObj;
  const params = {
    ContactFlowId: contactFlowID,
    InstanceId: getConnectInstanceId(AMAZON_CONNECT_ARN),
    ParticipantDetails: {
      DisplayName: vendorId,
    },
    Attributes: {
      // chatframework_Channel: channel,
      // chatframework_VendorId: vendorId,
      Phone: channel === 'FACEBOOK' ? displayName : vendorId,
      VendorId: vendorId,
      channel: channel,
      firstName: displayName,
      InitiationMethod: "INBOUND",
      email: email,
      customerName: displayName,
      Email: email,
      sender: consumerId,
      pagetoken: channel === 'FACEBOOK' ? displayName : vendorId,
      phoneNumber: vendorId,
      provider: "Meta",
      organizationID: orgID
    },
    "SupportedMessagingContentTypes": ["text/plain","text/markdown"]
  };
  console.log('Create new chat params', params);
  const command = new StartChatContactCommand(params);
  const result = await connect.send(command);
  console.log("start Chat contact: ", result);
  const startStreamingParams = {
    contactId: result.ContactId,
    participantId: result.ParticipantId
  }
  await startContactStreaming(channel, startStreamingParams);
  console.log('Create new chat results', result);

  const connectionCreds = await createParticipantConnection(
    result.ParticipantToken
  );
  console.log('Create participant connection results', connectionCreds);

  await updatePreviousConnectionData(
    existingParticipant,
    result
  );

  const currentTimeInSeconds = getCurrentTime();
  const ttlInSeconds = 24 * 60 * 60; // 24 hours in seconds
  const ttlAttribute = currentTimeInSeconds + ttlInSeconds;

  const ddbItem = {
    vendorId,
    consumerId,
    channel,
    contactId: result.ContactId,
    messageId: null,
    expiresAt: ttlAttribute, // expiration for the item
    previousContactId: existingParticipant === null ?
      'INITIAL_CHAT' : existingParticipant.previousContactId,
    s3Key: existingParticipant === null ? 'NONE' : existingParticipant.s3Key,
    nextContactId: 'CURRENT_CHAT',
    participantId: result.ParticipantId,
    participantToken: result.ParticipantToken,
    connectionCredentials: {
      token: connectionCreds.ConnectionToken,
      expiration: connectionCreds.Expiry,
    },
    datetime: Date.now(),
  };
  const ddbParams = {
    TableName: CONTACT_TABLE,
    Item: ddbItem,
  };
  console.log('Put participant info params', ddbParams);
  const putCommand = new PutCommand(ddbParams);
  const ddbResult = await ddb.send(putCommand);
  console.log('Put participant info result', ddbResult);
  return ddbItem;
};

const updatePreviousConnectionData = async (
  existingParticipant,
  startChatResult
) => {
  if (existingParticipant === null) {
    return;
  }
  else {
    const params = {
      TableName: CONTACT_TABLE,
      Key: {
        contactId: existingParticipant.previousContactId,
      },
      UpdateExpression: 'set nextContactId = :next',
      ExpressionAttributeValues: {
        ':next': startChatResult.ContactId,
      },
    };
    const command = new UpdateCommand(params);
    const ddbResult = await ddb.send(command);
    console.log('Put participant info result', ddbResult);
    return ddbResult;
  }
};

const createParticipantConnection = async (participantToken) => {
  const params = {
    ParticipantToken: participantToken,
    Type: ['CONNECTION_CREDENTIALS'],
    ConnectParticipant: true
  };
  console.log('Create participant params', params);
  const command = new CreateParticipantConnectionCommand(params);
  const result = await connectParticipant.send(command);
  console.log('Create participant result', result);
  return result.ConnectionCredentials;
};

const sendEvent = async (participant, eventType, messageId) => {
  if (!participant?.connectionCredentials?.token) {
    const ex = new Error('Participant credentials do not exist');
    console.log('Error sending Event', ex);
  }

  try {
    const params = {
      ConnectionToken: participant.connectionCredentials.token,
      ContentType: eventType,
      Content: JSON.stringify({ "messageId": messageId })
    };

    console.log('Send event params', params);
    const command = new SendEventCommand(params);
    const result = await connectParticipant.send(command);
    console.log('Send event result', result);
  } catch (error) {
    console.log('Error while sending event ', error);
  }
};

const getConnectInstanceId = (connectArn) => {
  const instanceArnSplit = connectArn.split('/');
  return instanceArnSplit[instanceArnSplit.length - 1];
};

const getCurrentTime = () => {
  return Math.floor(Date.now() / 1000);
};

module.exports = {
  getOrCreateParticipant,
  sendMessage,
  sendAcknowledgedEvent,
  sendTypingEvent,
  sendReadOrDeliveredEvent
};
