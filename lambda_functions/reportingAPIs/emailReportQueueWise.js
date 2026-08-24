const rds = require("rds");
const Joi = require("rds/node_modules/joi");
exports.handler = async (event, context, callback) => {

  const schema = Joi.object().keys({
    startTime: Joi.string().required(),
    endTime: Joi.string().required(),
    queueDuration: Joi.number().integer().required(),
    queueIds: Joi.array().items(Joi.string()).required(),
  }).unknown(true);

  console.log("EVENT ", event);
  const UserId = event.headers.userid || event.headers.Userid;

  const data = JSON.parse(event.body);
  const values = await schema.validate({ ...data });

  console.log("my values are: ", values);
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }

  const startTime = values ? values.value.startTime : null;
  const endTime = values ? values.value.endTime : null;
  const queueIds = values ? values.value.queueIds : null;
  const queueDuration = values ? values.value.queueDuration : null;
  const queueIdsFormatted = queueIds.map(item => `'${item}'`).join(', ');
  console.log({ queueIdsFormatted });

  let response = rds.response;

  try {
    const showData = await getData(UserId, queueDuration, startTime, endTime, queueIdsFormatted);
    console.log("my showdata: ", JSON.stringify(showData));

    if (showData.length > 0) {
      response.statusCode = 200;
      response.body = JSON.stringify(showData);
      callback(null, response);
    }
    else {
      response.statusCode = 200;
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


async function getData(UserId, queueDuration, startTime, endTime, queueIdsFormatted) {
  let Response = [];
  try {
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const SQL = `SELECT RCD.QueueName, RCD.queueId,
    COUNT(DISTINCT RCD.ContactId) AS Assigned,
    COUNT(DISTINCT CASE WHEN RCD.CallType = 'transfer' THEN RCD.ThreadId END) AS Transferred,
    COUNT(DISTINCT CASE WHEN RCD.CallType != 'transfer' OR RCD.CallType IS NULL THEN RCD.ThreadId END) AS Handled,
    COUNT(DISTINCT CASE WHEN RCD.Channel = 'EMAIL' AND EXISTS
    (SELECT 1 FROM Email_Activity EA WHERE EA.ThreadId = RCD.ThreadId AND EA.InitiationMethod = 'OUTBOUND') THEN RCD.ThreadId END) AS Replied,
    COUNT(DISTINCT CASE WHEN ET.IsActive = 0 THEN RCD.ThreadId END) AS Completed,
    TIME_FORMAT(SEC_TO_TIME(SUM(RCD.ACW)), '%H:%i:%s') AS wrapupTime,
    TIME_FORMAT(
    SEC_TO_TIME((SUM(RCD.ACW) + SUM(RCD.AgentInteractionDuration)) / COUNT(RCD.ContactId)),'%H:%i:%s') AS WorkTime,
    COUNT(CASE WHEN RCD.QueueDuration <= ? AND RCD.InitiationMethod = 'INBOUND' THEN 1 END) / COUNT(CASE WHEN RCD.InitiationMethod = 'INBOUND' THEN 1 END) * 100 AS SLA
    FROM Reporting_Call_Detail RCD
    INNER JOIN Email_Thread ET on RCD.ThreadId = ET.ThreadId
    WHERE RCD.InitiationTimestamp BETWEEN ? AND ?
    AND RCD.QueueName IS NOT NULL
    AND RCD.ThreadId IS NOT NULL
    AND RCD.Channel = 'EMAIL'
    AND RCD.QueueId IN (${queueIdsFormatted}) AND EXISTS (SELECT 1 FROM Email_Activity EA WHERE EA.ThreadId = RCD.ThreadId AND EA.AgentName IS NOT NULL)
    GROUP BY RCD.queueId;`;

    console.log("SQL Query : ", SQL);
    const db_result = await rds.getRecordFromRDS(conDB, SQL, [queueDuration, startTime, endTime]);
    console.log({ db_result });

    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");

    if (db_result.length > 0) {
      Response = db_result;
    }
    console.log({ Response });
  } catch (error) {
    console.log('ERROR ', error);
  }
  return Response;
}