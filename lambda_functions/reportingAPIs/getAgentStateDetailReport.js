const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
const rds = require("rds");

function parseRequestParams(event) {
  const { userid, source } = event.headers;
  const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  
  return {
    userid,
    source,
    startDate: body["startDate"] || null,
    endDate: body["endDate"] || null,
    agentId: body['agentId'] || null,
    downloadBit: body["downloadBit"] || null,
    offset: body["offset"],
    limit: body["limit"],
    connectionId: body["connectionId"],
    timeZoneOffset: body["timeZoneOffset"],
    dateFormat: body["dateFormat"]
  };
}

async function triggerDownloadLambda(params) {
  const payload = {
    connectionId: params.connectionId,
    timeZoneOffset: params.timeZoneOffset,
    dateFormat: params.dateFormat,
    userid: params.userid,
    source: params.source,
    startDate: params.startDate,
    endDate: params.endDate,
    agentId: params.agentId,
    limit: params.limit,
    offset: params.offset
  };
  
  console.log({ body: payload });
  
  const command = new InvokeCommand({
    FunctionName: process.env.DownloadAgentStateDetail,
    InvocationType: 'Event',
    Payload: Buffer.from(JSON.stringify(payload))
  });
  
  await lambda.send(command);
}

function buildSuccessResponse(result) {
  return {
    statusCode: 200,
    result: result.detailOfAgent,
    count: result.resultOfCountQuery[0] ? result.resultOfCountQuery[0]['Count'] : 0
  };
}

function createResponse(statusCode, body) {
  const response = rds.response;
  response.statusCode = statusCode;
  response.body = JSON.stringify(body);
  return response;
}

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  let response = rds.response;
  
  try {
    const params = parseRequestParams(event);
    
    if (params.downloadBit === true) {
      console.log("in downloadBit true");
      await triggerDownloadLambda(params);
      response = createResponse(200, { status: 200, message: "Download started" });
      return callback(null, response);
    }
    
    const result = await getAgentStateDetail(params.agentId, params.startDate, params.endDate, params.userid, params.source, params.limit, params.offset);
    console.log("result", result);
    
    if (result.length === 0) {
      response = createResponse(204, result);
    } else {
      const finalResponse = buildSuccessResponse(result);
      response.body = JSON.stringify(finalResponse);
      console.log({ response });
    }
    
    callback(null, response);
  }
  catch (error) {
    console.log("Error", error);
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};


async function getAgentStateDetail(agentId, startDate, endDate, userid, source, limit, offset) {
  const queryToFetchDetails = `SELECT
  EventId,
  AgentName,
  EventTimeStamp,
  AgentState,
  FirstName,
  LastName,
  COALESCE(AgentContactState, 'N/A') AS AgentContactState,
  ABS(TIMESTAMPDIFF(SECOND, EventTimeStamp, NextEventTimeStamp)) AS Duration
FROM (SELECT
    ued1.EventId,
    ued1.Username AS AgentName,
    ued1.EventTimeStamp,
    ued1.CurrentState AS AgentState,
    u.FirstName,
    u.LastName,
    ued1.CurrentContactState AS AgentContactState,
    LEAD(ued1.EventTimeStamp) OVER (PARTITION BY ued1.UserId
    ORDER BY ued1.EventTimeStamp) AS NextEventTimeStamp
  FROM Reporting_User_Event_Detail ued1
    INNER JOIN Users u
      ON u.UserId = ued1.UserId
  WHERE ued1.UserId = ?
  AND ued1.EventTimeStamp BETWEEN ? AND ?
  GROUP BY ued1.EventTimeStamp,
           ued1.Username,
           ued1.CurrentState,
           ued1.CurrentContactState) AS subquery
ORDER BY EventTimeStamp
LIMIT ? OFFSET ?`;
  const conDB = await rds.createConnectionwithDB(userid, true, source);
  const recordsOfAgentStateDetail = await rds.getRecordFromRDS(conDB, queryToFetchDetails, [agentId, startDate, endDate, limit, offset]);
  console.log("AgentStateDetailResult", recordsOfAgentStateDetail);

  const countQuery = `SELECT COUNT(*) as Count
                      FROM (SELECT
                      EventId,
                      AgentName,
                      EventTimeStamp,
                      AgentState,
                      FirstName,
                      LastName,
                      COALESCE(AgentContactState, 'N/A') AS AgentContactState,
                      ABS(TIMESTAMPDIFF(SECOND, EventTimeStamp, NextEventTimeStamp)) AS Duration
                    FROM (SELECT
                        ued1.EventId,
                        ued1.Username AS AgentName,
                        ued1.EventTimeStamp,
                        ued1.CurrentState AS AgentState,
                        u.FirstName,
                        u.LastName,
                        ued1.CurrentContactState AS AgentContactState,
                        LEAD(ued1.EventTimeStamp) OVER (PARTITION BY ued1.UserId
                        ORDER BY ued1.EventTimeStamp) AS NextEventTimeStamp
                      FROM Reporting_User_Event_Detail ued1
                        INNER JOIN Users u
                          ON u.UserId = ued1.UserId
                      WHERE ued1.UserId = ?
                      AND ued1.EventTimeStamp BETWEEN ? AND ?
                      GROUP BY ued1.EventTimeStamp,
                               ued1.Username,
                               ued1.CurrentState,
                               ued1.CurrentContactState) AS subquery
                    ORDER BY EventTimeStamp) AS subquery`
  const resultOfCountQuery = await rds.getRecordFromRDS(conDB, countQuery, [agentId, startDate, endDate]);
  console.log({resultOfCountQuery})
  await rds.endConnection(conDB);

 const detailOfAgent = recordsOfAgentStateDetail.map(item => ({
    AgentName: item.FirstName + ' ' + item.LastName,
    EventTimeStamp: item.EventTimeStamp ,
    AgentState: item.AgentState,
    AgentContactState: item.AgentContactState == 'null' ? '-': capitalizeFirstLetter(item.AgentContactState),
    Duration: item.Duration
  }));


  return { detailOfAgent, resultOfCountQuery };
}


function capitalizeFirstLetter(word) {
  if (word === "N/A") {
    return word;
  } else {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }
}