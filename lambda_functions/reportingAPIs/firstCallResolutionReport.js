const rds = require("rds")

function parseRequestParams(event) {
  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;
  const body = event.body;

  let orgId = body['orgId'];
  orgId = orgId == [] || orgId == '' ? null : orgId.toString();

  return {
    UserId,
    source,
    pHours: body["pHours"] || null,
    isWrapUp: body["isWrapUp"],
    startDateTime: body['startDateTime'] || null,
    endDateTime: body['endDateTime'] || null,
    orgId
  };
}

function processFcrReportItem(item) {
  item.Wrapup = item.Wrapup != null ? item.Wrapup.split(",") : null;
  item.Tag = item.Tag != null ? item.Tag.split(",") : null;
  console.log("object of wrapupss", item.Wrapup);
  return item;
}

function buildFcrReport(resultSet) {
  return resultSet.map(processFcrReportItem);
}

function buildCallCenterMetrics(resultSet) {
  if (!resultSet || resultSet.length === 0) return undefined;
  const item = resultSet[0];
  return {
    TotalNumberOfCalls: item.TotalNumberOfCalls,
    FCR: item.FCR,
  };
}

function buildTopFiveAgents(resultSet) {
  return resultSet.map(item => ({
    AgentName: item.AgentName,
    CallsHandlled: item['Calls Handlled'],
    FCR: item.FCR,
  }));
}

function buildMostUsedWrapup(resultSet) {
  if (!resultSet || resultSet.length === 0) return undefined;
  const item = resultSet[0];
  return {
    Name: item.Name,
    Value: item.Value,
  };
}

function transformResultData(result) {
  return {
    FcrReport: buildFcrReport(result[0]),
    CallCenterMetrics: buildCallCenterMetrics(result[1]),
    TopFiveAgents: buildTopFiveAgents(result[2]),
    MostUsedWrapup: buildMostUsedWrapup(result[3]),
  };
}

async function closeConnection(conDB) {
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }
}

async function fetchReportData(UserId, source, params) {
  const conDB = await rds.createConnectionwithDB(UserId, true, source);
  const sql = `Call RepeatCallers (?,?,?,?,?,?)`;
  console.log("orgId", params.orgId);
  const field = [params.pHours, params.isWrapUp, params.startDateTime, params.endDateTime, params.orgId, null];

  const result = await rds.getRecordFromRDS(conDB, sql, field);
  await closeConnection(conDB);

  return result;
}

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  try {
    const params = parseRequestParams(event);
    console.log("source: ", params.source);

    const result = await fetchReportData(params.UserId, params.source, params);
    console.log("result", result);

    if (result.length === 0) {
      return callback(null, {
        status: 404,
        message: "User doesn't exist",
        body: null,
      });
    }

    const responseBody = transformResultData(result);

    callback(null, {
      status: 200,
      body: responseBody,
    });
  } catch (error) {
    console.error("Error occurred:", error);
    callback(null, {
      status: error.statusCode || 500,
      message: error.message || "Internal Server Error",
      body: null,
    });
  }
};
