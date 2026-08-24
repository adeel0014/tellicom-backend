
exports.handler = async (event) => {
  console.log('Event', event);
  const waVerifyToken = process.env.VERIFY_TOKEN;
  
  const queryParams = event.queryStringParameters;
  const rVerifyToken = queryParams['hub.verify_token'];
  console.log("rVerifyToken: ", rVerifyToken);

  if (rVerifyToken === waVerifyToken) {
    const challenge = queryParams['hub.challenge'];
    console.log("Successfully verified token");
    const response = {
      statusCode: 200,
      body: parseInt(challenge),
    };
    return response;
  }
  else {
    console.log("'Wrong access token for WhatsApp'");
    const response = {
      statusCode: 200,
      body: JSON.stringify('Wrong access token for WhatsApp'),
    };
    return response;
  }
};
