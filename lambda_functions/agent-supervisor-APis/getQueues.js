const moment = require("rds/node_modules/moment-timezone");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log('event headers & query string params', { ...event.headers, ...event.queryStringParameters });

   const schema = Joi.object({
    userid: Joi.string().required(),
    channel: Joi.string().valid('VOICE', 'CHAT', 'TASK').optional()
  }).unknown(true);

  const { error, value } = schema.validate({ ...event.headers, ...event.queryStringParameters });

  let conDB;
  const Response = {};
  const voiceQueues = new Set();
  const chatQueues = new Set();
  const taskQueues = new Set();
  const response = rds.response;

  if (error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid input data.", error.details );
  }

  try {
  
    const dateTime = new Date();
    console.log("Current DateTime:::", dateTime);
    const sql_query = `SELECT  qrp.QueueId, q.QueueName, QC.ARN, qs.QueueAnswerTime, qrp.Channel, q.HoursOfOperationId, h.Timezone, h.Day, h.StartTime, h.EndTime
    FROM Queue_Routing_Profile qrp
    LEFT OUTER JOIN Queue_Detail q ON qrp.QueueId = q.QueueId
    LEFT OUTER JOIN Hours_Of_Operation h ON h.Id = q.HoursOfOperationId
    LEFT OUTER JOIN QuickConnect QC ON QC.AssociationId = qrp.QueueId
    LEFT JOIN Queue_Stats qs ON qrp.QueueId = qs.QueueId AND qs.Channel = qrp.Channel
    WHERE  
    q.Status = "ENABLED"
    and QC.ARN is not null`;
    
    conDB = await rds.createConnectionwithDB(value.userid, true);
    const result = await rds.getRecordFromRDS(conDB, sql_query);
    await rds.endConnection(conDB);
    console.log("Result::", result);
    
    if (result.length > 0) {
      const filteredQueues = getFilteredQueues(result, dateTime);
      console.log("Filtered Queues:",filteredQueues);
      filteredQueues.forEach((item) => {
        const queueData = {
          queueId: item.QueueId,
          queueName: item.QueueName,
          QuickConnectArn: item.ARN,
          QueueAnswerTime: item.QueueAnswerTime,
        };

        if (value.channel) {
          if (item.Channel === value.channel) {
            addQueueToSet(item.Channel, queueData, voiceQueues, chatQueues, taskQueues);
          }
        } else {
          addQueueToSet(item.Channel, queueData, voiceQueues, chatQueues, taskQueues);
        }
      });

      Response.voice = Array.from(voiceQueues).map((item) => JSON.parse(item));
      Response.chat = Array.from(chatQueues).map((item) => JSON.parse(item));
      Response.task = Array.from(taskQueues).map((item) => JSON.parse(item));

      console.log("VoiceQueues>>>", Response.voice, "ChatQueues>>>>", Response.chat, "TaskQueues>>>>>", Response.task);
    }

    response.statusCode = 200;
    response.body = JSON.stringify(Response);
    console.log({ response });
    callback(null, response);
  } catch (error) {
    console.log("In Catch:", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};

function addQueueToSet(channel, queueData, voiceQueues, chatQueues, taskQueues) {
  if (channel === 'VOICE') {
    voiceQueues.add(JSON.stringify(queueData));
  } else if (channel === 'CHAT') {
    chatQueues.add(JSON.stringify(queueData));
  } else if (channel === 'TASK') {
    taskQueues.add(JSON.stringify(queueData));
  }
}

function getFilteredQueues(result, datetime) {
  const queues = [];
  const uniqueTimezones = Array.from(new Set(result.map(item => item.Timezone)));
  console.log({ uniqueTimezones });

  for (const timezone of uniqueTimezones) {
    const currentTime = moment.tz(datetime, timezone);
    const time = currentTime.format('HH:mm:ss');
    const currentDay = currentTime.format('dddd').toUpperCase();

    const q = result.filter(item =>
      item.Timezone === timezone &&
      item.Day === currentDay &&
      (item.StartTime === "00:00:00" && item.EndTime === "00:00:00" ||
        (item.StartTime <= time && time <= item.EndTime))
    );

    queues.push(...q);
  }

  console.log("Filtered Queues:::::", queues);
  return queues;
}
