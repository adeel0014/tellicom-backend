const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {

  const schema = Joi.object().keys({
    startTime: Joi.string().required(),
    endTime: Joi.string().required(),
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



  let response = rds.response;

  try {
    let conDb;
    
    conDb = await rds.createConnectionwithDB(UserId, true);
    let showData = await getData(conDb,UserId, source, startTime, endTime );
    let widgetData = await getWidgetData(conDb, UserId,startTime,endTime) 
    await rds.endConnection(conDb);

    console.log("my showdata: ", JSON.stringify(showData))
    let data = {};
    data.statusCode = 200;
    data.showData = showData;
    data.widgetData = widgetData;
    response.body = JSON.stringify(data)
    callback(null, response);
  }
  catch (error) {
    console.log("ERROR IN CATCH", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};


async function getWidgetData(conDb,UserId, startTime, endTime) {
  let sql = "";
  let field = "";
  sql = `SELECT COUNT(ThreadId) AS totalThreads  FROM Email_Thread where DateTime between ? and ?`;
  field = [startTime, endTime];
  let result = await rds.getRecordFromRDS(conDb, sql, field);
  console.log("result got: ", result);
  return result[0].totalThreads;
}


async function getData(conDb,UserId, source, startTime, endTime) {

  const mainQuery = `SELECT
    et.ThreadId,
    et.InitiationMethod,
    et.FromEmail AS CustomerEmail,
    et.ToEmail AS OrganizationEmail,
    et.DateTime,
    et.subject,
    COUNT(a.ActivityID) AS TotalActivities,
    MAX(a.AgentName) AS ResolvedBy,
    TIMESTAMPDIFF(SECOND, MIN(a.ActivityTime), MAX(a.ActivityTime)) AS Duration
    FROM Email_Thread et
    LEFT JOIN
    Email_Activity a on a.ThreadId = et.ThreadId
    WHERE et.IsActive = 1 
    AND DateTime between ? AND ?
    GROUP BY et.ThreadId
    ORDER BY et.ThreadId DESC`;
  let mainQueryResult = await rds.getRecordFromRDS(conDb, mainQuery, [startTime, endTime]);
  console.log("MainQueryResult: ", mainQueryResult);
  return mainQueryResult
}

