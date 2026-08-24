const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;

  event = event.queryStringParameters;
  let contactAddress = event["phonenumber"] ? event["phonenumber"] : event["email"];
  let offset = event.offset ? event.offset : null;
  let max = event.max ? event.max : null;

  offset = parseInt(offset);
  max = parseInt(max);

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let response = rds.response;
  let Response = {};
  try {
    let SQL = `SELECT 
    d.ContactId,
    d.UserId,
    d.ContactAddress,
    d.Channel,
    d.InitiationTimestamp,
    d.InitiationMethod,
    d.RecordingId,
    d.ConnectedToAgentTimestamp,
    (IFNULL(d.AgentInteractionDuration, 0) + IFNULL(d.CustomerHoldDuration, 0) + IFNULL(d.ACW, 0)) AS AgentInteractionDuration, -- Adding ACW to AgentInteractionDuration
    d.CustomerHoldDuration,
    d.ACW,
    d.QueueName,
    d.ThreadId,
    d.SubType,
    e.Deleted,
    d.Feedback    
  FROM Reporting_Call_Detail d
    LEFT OUTER JOIN Email_Thread e
      ON d.ThreadId = e.ThreadId    
  Where ContactAddress = ?
 AND d.InitiationMethod != 'EXTERNAL_OUTBOUND'
  AND NOT ((d.InitiationMethod = 'INBOUND')
 
    AND (d.ConnectedToAgentTimestamp IS NULL)
)
  ORDER BY d.InitiationTimestamp DESC
  LIMIT ? OFFSET ?`;
    const result = await rds.getRecordFromRDS(conDB, SQL, [contactAddress, max, offset]);
    console.log("result: ", JSON.stringify(result));
    await getAgentNames(conDB, result);

    Response = {
      Contacts: result,
      count: 30
    }
    console.log({ Response });
    response.statusCode = 200;
    response.body = JSON.stringify(Response);

  }
  catch (error) {
    console.log({ error });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    await rds.endConnection(conDB);
    console.log({ response });
    callback(null, response);
  }
};
async function getAgentNames(conDB, interactions) {
  let userIds = interactions.map(r => { return r.UserId });

  const query = 'SELECT UserId,FirstName,LastName from Users where  find_in_set (UserId,?)';
  let users = await rds.getRecordFromRDS(conDB, query, [userIds.toString()]);
  console.log('Users ', users);
  setAgentNameInData(users, interactions)

}

function setAgentNameInData(users, interactions) {
  for (const interaction of interactions) {
    console.log(`UserId `, interaction.UserId);
    let user = users.find(r => r.UserId == interaction.UserId);
    console.log(`User `, user);
    if (user) {
      interaction['FirstName'] = user.FirstName;
      interaction['LastName'] = user.LastName;
    }

  }
}
