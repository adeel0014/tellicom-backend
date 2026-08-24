const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {

  const schema = Joi.object().keys({
    threadId: Joi.number().required(),
  }).unknown(true)

  console.log("EVENT", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ", source);
  console.log("the type is: ", typeof(event.body))


  const data = JSON.parse(event.body);
  const values = await schema.validate({ ...data });
  console.log("my values are: ", values)
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }


  /////////////////////////////////////////////////////////////////////////////

  let threadId = values ? values.value.threadId : null;
  let downloadBit = values ? values.value.downloadBit : null;
  

  let fetchingOffSetAndLimit = setOffSetAndLimit(values, downloadBit);
  console.log({ fetchingOffSetAndLimit });

  let response = rds.response;

  try {

    let showData = await getData(UserId, source,threadId, fetchingOffSetAndLimit.limit, fetchingOffSetAndLimit.offset);
    console.log("my showdata: ", JSON.stringify(showData))
    let data = {};
    data.statusCode = 200;
    data.showData = showData;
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


async function getData(UserId, source, threadId, limit,offset) {

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let SQL = `SELECT
et.FromEmail as CustomerEmail, et.ToEmail as OrganizationEmail,
a.InitiationMethod, a.ActivityTime as Time, a.TEXT as Message, a.AgentName, a.Attributes ,
rcd.QueueName, rcd.AgentInteractionDuration
FROM
    Email_Activity a
LEFT JOIN
    Email_Thread et ON et.ThreadID = a.ThreadID
LEFT JOIN
    Reporting_Call_Detail rcd ON a.ContactId = rcd.ContactId
WHERE
et.ThreadId = ?
ORDER BY
    et.DateTime DESC;`;

  console.log({ SQL });
  let result = await rds.getRecordFromRDS(conDB, SQL, [threadId]);
  console.log("result", result);

  await rds.endConnection(conDB);
  console.log("Connection Ended Successfully");

  let Contacts = []
  if (result.length > 0) {
    for (const item of result) {
      item.Attributes = JSON.parse(item.Attributes)
      Contacts.push({
        Message: item.Message,
        CC: item.Attributes.cc,
        CustomerEmail: item.CustomerEmail,
        OrganizationEmail: item.OrganizationEmail,
        StartTime: item.Time,
        InitiationMethod: item.InitiationMethod,
        AgentName: item.AgentName,
        QueueName: item.QueueName,
        TotalDuration: item.AgentInteractionDuration,
        Attributes: item.Attributes

      });
    }
  }
  console.log({ Contacts })
  return Contacts
}
