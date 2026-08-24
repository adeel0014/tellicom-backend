const wa = require('./lib/handlers/whatsapp');
const fb = require('./lib/handlers/facebook');


exports.handler = async (event, callback) => {
  console.log('Event', event);

  if (event.path === undefined) {
    console.log('SMS Request detected');
  }
  else {
    try {
      console.log('Digital channel Request detected');
      await processDigitalChannelRequest(event);
    } catch (error) {
      console.log('ERROR IN HANDLER ',error);
    }
    
  }

  const response = {
    statusCode: 200,
    body: JSON.stringify({}),
  };
  return response;
};

const processDigitalChannelRequest = async (event, callback) => {
  let validRequest;
  switch (event.path) {
    case '/webhook/whatsapp':
      console.log('WhatsApp channel detected.');
      validRequest = await wa.validateRequest(event);
      if (!validRequest) {
        console.log('Invalid payload signature');

        return {
          statusCode: 403,
          body: 'Request validation failed',
        };
      }
      else {
        console.log('Process whatsapp event body');
        await wa.handler(event.body);
      }
      break;
    case '/webhook/facebook':
      console.log('Facebook channel detected.');
      validRequest = await fb.validateRequest(event);
      if (!validRequest) {
        console.log('Invalid payload signature');
        return {
          statusCode: 403,
          body: 'Request validation failed',
        };
      }
      else {
        console.log('Process facebook event body');
        await fb.handler(event.body);
      }
      break;
    default:
      console.log(
        `Request path "${event.path}" does not match any expected paths.`
      );
      break;
  }
};

const processSnsRequest = async (event) => {
  for (const record of event.Records) {

    if (record.EventSource === 'aws:sns') {
      await sms.handler(record.Sns.Message);
    }
  }
};
