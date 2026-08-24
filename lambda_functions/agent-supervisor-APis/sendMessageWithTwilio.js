const { PinpointSMSVoiceV2Client, SendTextMessageCommand } = require("@aws-sdk/client-pinpoint-sms-voice-v2");
const rds = require('rds')

exports.handler = async (event, context, callback) => {
  const userId = event.headers.userid || event.headers.Userid;
  const client = await getPinpointClient(userId);
  const res = rds.response;
  let conDB = await rds.createConnectionwithDB(userId, true);

  const params = {
    DestinationPhoneNumber: event.body.toNumber,
    MessageBody: event.body.messageBody,
    OriginationPhoneNumber: event.body.fromNumber
  };

  try {
    const command = new SendTextMessageCommand(params);
    const response = await client.send(command);
    let timezone = await rds.getTimezone(conDB);
    let timeNow = await rds.formatTimezone(timezone, new Date())

    let sql2 = `INSERT INTO Outbound_Sms_History (FromNumber, ToNumber, AgentId, OrgId, MessageBody, MessageId, Messagetime) VALUES(?, ?, ?, ?, ?, ?, ?)`;
    let values = [
        event.body.fromNumber,
        event.body.toNumber,
        event.body.agentId,
        "",
        event.body.messageBody,
        response.MessageId,
        timeNow
    ];
    rds.getRecordFromRDS(conDB, sql2, values);
    await rds.endConnection(conDB);

    res.statusCode = 200;
    res.body = response.MessageId

    callback(null, response);
    console.log("Outbount Message sent successfully:", response);

  } catch (error) {
    console.log("Error occurred while sending outbound SMS," + error);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    callback(null, {
      status: 400,
      message: "Error occurred while sending outbound SMS," + error
  });
  }

};


async function getPinpointClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({stsResponse});
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      client = new PinpointSMSVoiceV2Client({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new PinpointSMSVoiceV2Client({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting ConnectCasesClient", error);
    
  }
}