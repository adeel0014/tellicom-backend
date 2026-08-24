const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = (event, context, callback) => {
  console.log({ event });
  event = event.body;

  const SEQUENCESHIFT_IFRAME_HOSTNAME = event.hostname;

  const SEQUNCESHIFT_PAYLINE_INSTANCE_NAME = event.instancename;

  const SEQUENCESHIFT_AGENT_USERNAME = event.username;
  
  const SEQUENCESHIFT_AGENT_TOKEN = event.token;



  function encodeQueryData(data) {

    const ret = [];

    for (let d in data) ret.push(encodeURIComponent(d) + "=" + encodeURIComponent(data[d]));

    return ret.join("&");

  }

  let timestamp = new Date().toISOString();



  // call end session endpoint

  const end_session_payload = {

    agent: SEQUENCESHIFT_AGENT_USERNAME,

    instance: SEQUNCESHIFT_PAYLINE_INSTANCE_NAME,

    timestamp: timestamp,

  }

  const ordered_payload = {};



  Object.keys(end_session_payload)

    .sort((a, b) => a.localeCompare(b))

    .forEach(function(key) {

      ordered_payload[key] = end_session_payload[key];

    });

  const encoded_payload = encodeQueryData(ordered_payload);
  const hash = CryptoJS.HmacSHA256(encoded_payload, SEQUENCESHIFT_AGENT_TOKEN);
  const encoded_signature = hash.toString(CryptoJS.enc.Base64);
  end_session_payload.signature = encoded_signature;
  let ApiResponse = {};
  axios.get(SEQUENCESHIFT_IFRAME_HOSTNAME + "/end?" + encodeQueryData(end_session_payload))
    .then((response) => {
      ApiResponse.status = response.status;
      console.log('Response From End Session Payshield API', { ApiResponse });
      callback(null, ApiResponse);
    }).catch(() => {
      ApiResponse.status = '500';
      ApiResponse.body = "Error occured ";
      console.log('inside catch');
      callback(null, ApiResponse);

    });

};
