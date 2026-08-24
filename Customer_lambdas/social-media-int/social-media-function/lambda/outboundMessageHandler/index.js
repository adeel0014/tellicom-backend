const wa = require('./lib/handlers/whatsapp');
const fb = require('./lib/handlers/facebook');
const { lookupContactId, deleteRecord } = require('./lib/outboundHelper');
const SMS_CHANNEL_TYPE = 'SMS';
const FB_CHANNEL_TYPE = 'FACEBOOK';
const WA_CHANNEL_TYPE = 'WHATSAPP';
const CUSTOMER_ROLE = 'CUSTOMER';
const PARTICIPANT_LEFT_CONTENT_TYPE =
  'application/vnd.amazonaws.connect.event.participant.left';
const CHAT_ENDED_CONTENT_TYPE =
  'application/vnd.amazonaws.connect.event.chat.ended';
const CUSTOMER = 'CUSTOMER';
const ALL = 'ALL';

exports.handler = async (event) => {
  console.log('Event', event);
  console.log(JSON.stringify(event));

  if (event.Records === undefined) {
    const errorText = 'Unsupported event type. event.Records not defined.';
    console.log(errorText);
    throw new Error(errorText);
  }

  console.log(`Processing ${event.Records.length} records`);

  for (const record of event.Records) {
    if (!validateRecord(record)) {
      continue;
    }

    // Lookup contact info from Dynamo
    const recordLookup = await lookupContactId(
      record.Sns.MessageAttributes.InitialContactId.Value
    );

    // If record doesn't exist, report error
    if (recordLookup === null) {
      console.log(
        `Record not found for ContactID "${record.Sns.MessageAttributes.InitialContactId.Value}"`,
        record.Sns
      );
      continue;
    }
    if (record.Sns.MessageAttributes.Type.Value !== 'ATTACHMENT') {
      if (record.Sns.MessageAttributes.ContentType.Value === CHAT_ENDED_CONTENT_TYPE) {
        await deleteRecord(recordLookup.contactId);
        continue;
      }
    }

    await handleMessage(record, recordLookup);

  }
};

const validateRecord = (record) => {
  try {
    const attrs = record.Sns?.MessageAttributes || {};
    const participantRole = attrs.ParticipantRole?.Value;
    const contentType = attrs.ContentType?.Value;
    const messageVisibility = attrs.MessageVisibility?.Value;
    const type = attrs.Type;
  
    console.log("testing the object: ", attrs.ContentType);
  
    if (record.EventSource !== 'aws:sns') {
      console.log('Unsupported event source for record. Record will not be processed.', record);
      return false;
    }
  
    // Ensure we don't send customer messages back to the customer.
    if (
      (attrs.ParticipantRole === undefined || participantRole === CUSTOMER_ROLE) &&
      contentType !== CHAT_ENDED_CONTENT_TYPE &&
      ((messageVisibility === CUSTOMER || messageVisibility === ALL) &&
        messageVisibility !== CUSTOMER)
    ) {
      console.log('Customer event. Ignoring.');
      return false;
    }
  
    // Event for the agent leaving the conversation
    if (
      (attrs.ContentType === undefined || contentType === PARTICIPANT_LEFT_CONTENT_TYPE) &&
      type === undefined
    ) {
      console.log('Agent leaving conversation event. Ignoring.');
      return false;
    }
    return true;
  } catch (error) {
    console.log('Error validating record', {error, record});
    throw error;
  }
};

const handleMessage = async (record, recordLookup) => {
  switch (recordLookup.channel) {
    case SMS_CHANNEL_TYPE:
      await sms.handler(recordLookup.consumerId, recordLookup.vendorId, JSON.parse(record.Sns.Message));
      break;
    case FB_CHANNEL_TYPE:
      await fb.handler(recordLookup.consumerId, recordLookup.vendorId, recordLookup.connectionCredentials.token, JSON.parse(record.Sns.Message));
      break;
    case WA_CHANNEL_TYPE:
      await wa.handler(recordLookup.consumerId, recordLookup.vendorId, recordLookup.connectionCredentials.token, JSON.parse(record.Sns.Message));
      break;
    default:
      console.log(`Unsupported channel type: ${recordLookup.channel}`);
      break;
  }
};
