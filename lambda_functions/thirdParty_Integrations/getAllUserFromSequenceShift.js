const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = (event, context, callback) => {
  const payshieldAccessKey = process.env.payshieldAccessKey;
  const payshieldAccessSecret = process.env.payshieldAccessSecret;
  console.log({ event });
  let userObj = []
  let body = event.body
    console.log("username is: ", body.userName);
    console.log("instance is: ", body.instanceName);


  let timestamp = new Date().toISOString();
  let payload = {
    timestamp: timestamp,
  };
  let url = "https://api.payshield.com.au/2/payline/users?timestamp=" + timestamp;
  const payshieldSignature = generateSignature(payload, payshieldAccessSecret);
  console.log("Hit URL ", url);
  let ApiResponse = {};
  axios
    .get(url, {
      headers: {
        "Content-Type": "application/json",
        "Payshield-Key": payshieldAccessKey,
        "Payshield-Signature": payshieldSignature,
      },
    })
    .then((response) => {
      ApiResponse = response.data;
      response.status = 200; 
      console.log("All Users From Sequence Shift", ApiResponse)
      const user = ApiResponse.find(item => (item.user_name === body.userName) && (item.instance === body.instanceName));
      if (user == null || user == 'null' || !user){
        response.status = 204
      }
      console.log("user is: ", user)
       userObj.push({
        user_name: user.user_name,
        instance: user.instance,
        key: user.key
      })
      console.log("userobj: ", userObj);
      callback(null, userObj);
    })
    .catch((e) => {
      ApiResponse.status = '500';
      ApiResponse.body = "Error occured";
      console.log('inside catch');
      callback(null, userObj);
      console.log("error", e);
    });

};

function generateSignature(payload, token) {
  const ordered_payload = {};
  Object.keys(payload)
    .sort((a, b) => a.localeCompare(b))
    .forEach(function(key) {
      ordered_payload[key] = payload[key];
    });
  const encoded_payload = encodeQueryData(ordered_payload);
  const hash = CryptoJS.HmacSHA256(encoded_payload, token);
  const encoded_signature = hash.toString(CryptoJS.enc.Base64);
  console.log("encoded: ", encoded_signature)
  return encoded_signature;
}

function encodeQueryData(data) {
  const ret = [];
  for (let d in data) ret.push(encodeURIComponent(d) + "=" + encodeURIComponent(data[d]));
  return ret.join("&");
}
