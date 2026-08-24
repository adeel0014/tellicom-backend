const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {

  const schema = Joi.object().keys({
    startTime: Joi.string().required(),
    endTime: Joi.string().required(),
    username: Joi.string().required(),
  }).unknown(true)

  console.log("EVENT", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ", source);


  const data = JSON.parse(event.body);
  const values = await schema.validate({ ...data });

  console.log("my values are: ", values)
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }

  let startTime = values ? values.value.startTime : null;
  let endTime = values ? values.value.endTime : null;
  let username = values ? values.value.username : null;
  let userNameFormatted = username?.split(',');
  userNameFormatted = userNameFormatted.map(item => `'${item}'`).join(', ');

  let response = rds.response;

  try {


    let showData = await getData(UserId, source, startTime, endTime, userNameFormatted);
    console.log("my showdata: ", JSON.stringify(showData))

    if (showData.length > 0) {
      let data = {};
      data.statusCode = 200;
      data.showData = showData;
      response.body = JSON.stringify(data)
      callback(null, response);
    }
    else {
      let data = {};
      data.statusCode = 204;
      data.showData = [];
      response.body = JSON.stringify({ statusCode: 204, message: "Data is not retrieved" });
      callback(null, response);
    }

  }
  catch (error) {
    console.log("ERROR IN CATCH", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};


async function getData(UserId, source, startTime, endTime, userNameFormatted) {

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let SQL = `WITH FilteredData AS (
    SELECT U.UserName,
           COUNT(CASE WHEN CD.Channel ='EMAIL' AND (CD.InitiationMethod = 'INBOUND' OR CD.InitiationMethod = 'TRANSFER' )THEN CD.UserId END) AS EmailReceivedCount,
           COUNT(CASE WHEN CD.Channel ='EMAIL' AND (CD.InitiationMethod = 'OUTBOUND') THEN CD.UserId END) AS EmailSentCount,
           COUNT(CASE WHEN CD.Channel = 'VOICE' THEN 1 END) AS TotalVoiceCount,
           COUNT(CASE WHEN CD.Channel IN ('WEB', 'CHAT', 'FACEBOOK', 'WHATSAPP', 'MOBILE') THEN 1 END) AS TotalChatCount,
           AVG(CASE  WHEN  CD.Channel ='EMAIL' AND CD.InitiationMethod = 'INBOUND' THEN CD.AgentInteractionDuration END) AS AvgInboundInteractionDuration,
           AVG(CASE WHEN CD.Channel = 'EMAIL' THEN CD.ACW END) AS AverageACW
    FROM Users AS U
    LEFT JOIN Reporting_Call_Detail AS CD ON U.UserId = CD.UserId
    WHERE U.UserName IN (
    ${userNameFormatted}
    )
     AND CD.InitiationTimestamp BETWEEN ? AND ?
    GROUP BY U.UserName
  )
  SELECT FD.UserName, 
         FD.EmailReceivedCount, 
         FD.EmailSentCount, 
         (FD.EmailReceivedCount + FD.EmailSentCount) AS TotalCountEmail,
         FD.TotalVoiceCount,
         FD.TotalChatCount,
         FD.AvgInboundInteractionDuration, 
         FD.AverageACW,
         AFT.AverageFirstResponseTime
  FROM FilteredData AS FD
  LEFT JOIN (
    WITH FilteredData AS (
      SELECT U.UserName,
             AVG(CASE WHEN CD.Channel ='EMAIL' AND CD.InitiationMethod = 'INBOUND' THEN CD.AgentInteractionDuration END) AS AverageFirstResponseTime
      FROM Users AS U
      LEFT JOIN Reporting_Call_Detail AS CD ON U.UserId = CD.UserId
      WHERE U.UserName IN (
    ${userNameFormatted}
      )
     AND CD.InitiationTimestamp BETWEEN ? AND ?
      GROUP BY U.UserName
    )
    SELECT UserName, AVG(AgentInteractionDuration) AS AverageFirstResponseTime
    FROM Users AS U
    JOIN Reporting_Call_Detail AS CD ON U.UserId = CD.UserId
    WHERE U.UserName IN (
    ${userNameFormatted}
    )
     AND CD.InitiationTimestamp BETWEEN ? AND ?
    GROUP BY UserName
  ) AS AFT ON FD.UserName = AFT.UserName;
  `;
  console.log("111SQLQuery: ", SQL);
  let result = await rds.getRecordFromRDS(conDB, SQL, [startTime, endTime, startTime, endTime, startTime, endTime]);
  console.log("result", result);

  await rds.endConnection(conDB);
  console.log("Connection Ended Successfully");

  let Contacts = []
  if (result.length > 0) {
    for (const item of result) {
      Contacts.push({
        UserName: item.UserName,
        TotalCountEmail: item.TotalCountEmail,
        EmailReceivedCount: item.EmailReceivedCount,
        EmailSentCount: item.EmailSentCount,
        AvgInboundInteractionDuration: item.AvgInboundInteractionDuration,
        TotalVoiceCount: item.TotalVoiceCount,
        TotalChatCount: item.TotalChatCount,
        AverageACW: item.AverageACW,
        AverageFirstResponseTime: item.AverageFirstResponseTime,
      });
    }
  }

  console.log({ Contacts })
  return Contacts
}