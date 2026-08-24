'use strict';
const VERIFY_TOKEN = "VerifyTokenHU9urydrGz4gvBSsnYgCTZYT5FBL";

exports.handler = async (event, context, callback) => {
  console.log("event", JSON.stringify(event));

  if (event["hub.verify_token"] ) {
    const rVerifyToken = event["hub.verify_token"];

    if (rVerifyToken === VERIFY_TOKEN) {
      const challenge = event['hub.challenge'];
      callback(null, parseInt(challenge))
    }
    else {
      callback(null, 'Error, wrong validation token');
    }
  }
};