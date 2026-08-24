const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {

  const schema = Joi.object().keys({
    startTime: Joi.string().required(),
    endTime: Joi.string().required(),
    username: Joi.string().required(),
    callType: Joi.array().required(),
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


  /////////////////////////////////////////////////////////////////////////////

  let startTime = values ? values.value.startTime : null;
  let endTime = values ? values.value.endTime : null;
  let username = values ? values.value.username : null;
  let callType = values ? values.value.callType : null
  callType = callType == '' ? null : callType.map(type => type.toUpperCase()).toString();
  let downloadBit = values ? values.value.downloadBit : null;


  let fetchingOffSetAndLimit = setOffSetAndLimit(values, downloadBit);
  console.log({ fetchingOffSetAndLimit });

  let response = rds.response;

  try {

    if (downloadBit && downloadBit === true) {
      let body = {
        connectionId: values?.value?.connectionId,
        dateFormat: values?.value?.dateFormat,
        UserId: UserId,
        source: source,
        startTime: startTime,
        endTime: endTime,
        username: username,
        callType: callType,
        fetchingOffSetAndLimit
      }
      const params = {
        FunctionName: process.env.downloadEmailDetailSummaryReport,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(body))
      };
      const command = new InvokeCommand(params);
      await lambda.send(command);

      response.statusCode = 200;
      response.body = JSON.stringify({ status: 200, message: "Download started" });
      callback(null, response);


    }
    else {
      const dataobj = { startTime, endTime, username, callType };
      let showData = await getData(UserId, dataobj);
      console.log("my showdata: ", JSON.stringify(showData))
      let data = {};
      data.statusCode = 200;
      data.showData = showData;
      response.body = JSON.stringify(data)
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




function setOffSetAndLimit(values, downloadBit) {
  let offset;
  let limit;
  if (downloadBit && downloadBit === true) {
    limit = 80000
    offset = 0;
  }
  else {
    offset = values?.value ? values.value?.offset : 0;
    limit = values?.value ? values?.value?.limit : 50;

  }
  return { limit, offset }

}


async function getData(UserId, dataobj) {
  const { startTime, endTime, username, callType } = dataobj;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let SQL = `SELECT
    et.*,
    MIN(a.ActivityTime) AS FirstActivityTimestamp,
    MAX(a.ActivityTime) AS LastActivityTimestamp,
    SUM(CASE WHEN a.AgentName = ? THEN 1 ELSE 0 END) AS AgentTotalActivities,
    COUNT(a.ActivityTime) AS TotalActivities,
    TIMESTAMPDIFF(SECOND, MIN(a.ActivityTime), MAX(a.ActivityTime)) AS ActivityDurationInSeconds
FROM
    Email_Thread et
INNER JOIN
    Email_Activity a ON et.ThreadId = a.ThreadId
WHERE
    et.DateTime BETWEEN ? AND ?
    AND FIND_IN_SET(et.InitiationMethod, IFNULL(?, et.InitiationMethod))
GROUP BY
    et.ThreadID, et.DateTime
HAVING
    AgentTotalActivities > 0  
ORDER BY
    et.DateTime DESC;`;

  console.log({ SQL });
  let result = await rds.getRecordFromRDS(conDB, SQL, [username, startTime, endTime, callType]);
  console.log("result", result);

  await rds.endConnection(conDB);
  console.log("Connection Ended Successfully");

  let Contacts = []
  if (result.length > 0) {
    for (const item of result) {
      Contacts.push({
        ThreadId: item.ThreadId,
        CustomerEmail: item.FromEmail,
        OrganizationEmail: item.ToEmail,
        Subject: item.subject,
        StartTime: item.FirstActivityTimestamp,
        IsActive: item.IsActive,
        InitiationMethod: item.InitiationMethod,
        TotalActivities: item.TotalActivities,
        TotalDuration: item.ActivityDurationInSeconds

      });
    }
  }
  console.log({ Contacts })
  return Contacts
}
