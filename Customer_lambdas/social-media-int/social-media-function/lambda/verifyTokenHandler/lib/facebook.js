
exports.handler = async (event) => {
  console.log('Event', event);
  const verifyToken = process.env.VERIFY_TOKEN;

  const queryParams = event.queryStringParameters;
  const rVerifyToken = queryParams['hub.verify_token'];
  if (rVerifyToken === verifyToken) {
    const challenge = queryParams['hub.challenge'];
    const response = {
      statusCode: 200,
      body: parseInt(challenge),
    };
    return response;
  }
  else {
    console.log("'Wrong access token for Facebook'");
    const response = {
      statusCode: 200,
      body: JSON.stringify('Wrong validation token'),
    };
    return response;
  }
};
