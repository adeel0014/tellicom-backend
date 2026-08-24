const rds = require("rds");
const Joi = require("rds/node_modules/joi");
exports.handler = async (event, context, callback) => {

  const schema = Joi.object().keys({
    startTime: Joi.string().required(),
    endTime: Joi.string().required(),
    userIds: Joi.array().items(Joi.string()).required()
  }).unknown(true);

  console.log("EVENT ", event);
  const UserId = event.headers.userid || event.headers.Userid;

  const data = JSON.parse(event.body);
  const values = await schema.validate({ ...data });

  console.log("my values are: ", values);
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }

  let startTime = values ? values.value.startTime : null;
  let endTime = values ? values.value.endTime : null;
  let userIds = values ? values.value.userIds : null;
  userIds = userIds.map(item => `'${item}'`).join(', ');

  let response = rds.response;

  try {
    let showData = await getData(UserId, startTime, endTime, userIds);
    console.log("my showdata: ", JSON.stringify(showData));
    console.log('HERE_1', showData.length);
    if (showData.length > 0) {
      let data = {};
      data.statusCode = 200;
      data.showData = showData;
      response.body = JSON.stringify(data);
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

async function getData(UserId, startTime, endTime, userIds) {
  let Response = [];
  try {
    let conDB = await rds.createConnectionwithDB(UserId, true);
    const SQL = `SELECT
    U.FirstName,
    U.LastName,
    COUNT(
        DISTINCT CASE
            WHEN RCD.InitiationMethod IN ('INBOUND', 'TRANSFER') THEN RCD.ContactId
        END
    ) AS Assigned,
    COUNT(
        DISTINCT CASE
            WHEN RCD.CallType = 'transfer' THEN RCD.ContactId
        END
    ) AS Transferred,
    COUNT(
        CASE
            WHEN RCD.Channel = 'EMAIL'
            and RCD.CallType = 'handle'
            and ET.IsActive = 1 THEN ET.IsActive
        END
    ) AS Closed,
    COUNT(
        CASE
            WHEN RCD.Channel = 'EMAIL'
            and RCD.CallType = 'handle'
            and ET.IsActive = 0 THEN ET.IsActive
        END
    ) AS Completed,
    RCD.InitiationMethod,
    RCD.Channel,
    RCD.QueueId
FROM
    Reporting_Call_Detail RCD
    INNER JOIN Users U on U.UserId = RCD.UserId
    INNER JOIN Email_Thread ET on RCD.ThreadId = ET.ThreadId
WHERE
    1 = 1
    AND RCD.InitiationTimestamp BETWEEN ?
    AND ?
    AND RCD.ThreadId IS NOT NULL
    AND RCD.UserId IN (${userIds})
GROUP BY
    (RCD.UserId);`;
    
    console.log("SQL Query: ", SQL);
    let result = await rds.getRecordFromRDS(conDB, SQL, [startTime, endTime]);
    console.log({ result });

    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");

    if (result.length > 0) {
      for (const item of result) {
        Response.push({
          UserName: item.FirstName + ' ' + item.LastName,
          Assigned: item.Assigned,
          TotalEmailCount: item.TotalEmailCount,
          Transferred: item.Transferred,
          Closed: item.Closed,
          Completed: item.Completed,
          InitiationMethod: item.InitiationMethod,
          Channel: item.Channel,
          QueueId: item.QueueId
        });
      }
    }
    console.log({ Response });
    return Response;
  } catch (error) {
    console.log('ERROR ', error);
    return Response;
  }
}