const fb = require('./lib/facebook');
const wa = require('./lib/whatsapp');

exports.handler = async (event) => {
  console.log("Event: ", event);

  switch (event.path) {
    case '/webhook/facebook':
      console.log('Facebook channel detected.');
      return await fb.handler(event);
    case '/webhook/whatsapp':
      console.log('WhatsApp channel detected.');
      return await wa.handler(event);
    default:
      console.log(
        `Request path "${event.path}" does not match any expected paths.`
      );
      return {
        statusCode: 400,
          body: JSON.stringify({}),
      };
  }
};
