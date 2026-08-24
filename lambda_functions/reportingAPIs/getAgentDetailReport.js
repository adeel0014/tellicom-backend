const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  event = JSON.parse(event.body);
  let startDate = event["startDate"] ? event["startDate"] : null;
  let endDate = event["endDate"] ? event["endDate"] : null;
  let queueIds = event['queueIds'];

  queueIds = queueIds == [] || queueIds == '' ? null : queueIds.toString();
  let callType = event['callType'];
  if (callType.includes("Inbound")) {
    callType.push('WEBRTC_API');
  }
  callType = callType == '' ? null : callType.map(type => type.toUpperCase()).toString();
  let agentIds = event['agentIds'];
  agentIds = agentIds == [] || agentIds == '' ? null : agentIds.toString();
  let fetchingOffSetAndLimit = setOffSetAndLimit(event);

  let response = rds.response;

  try {

    if (event["downloadBit"] && event["downloadBit"] === true) {

      let body = {
        timeZoneOffset: event["timeZoneOffset"],
        dateFormat: event["dateFormat"],
        source: source,
        connectionId: event["connectionId"],
        UserId: UserId,
        startDate: startDate,
        endDate: endDate,
        queueIds: queueIds,
        callType: callType,
        agentIds: agentIds,
        fetchingOffSetAndLimit

      }
      const params = {
        FunctionName: process.env.DownloadAgentDetail,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(body))
      };
      const command = new InvokeCommand(params);
      await lambda.send(command);
      console.log("download bit true");
      response.statusCode = 200;
      response.body = JSON.stringify({ status: 200, message: "Download started" });
      callback(null, response);

    }

    else {
      const dataObj = { source, startDate, endDate, agentIds, queueIds, callType, fetchingOffSetAndLimit };
      let showData = await fetchingDataFromDb(UserId, dataObj);
      console.log({ showData });
      console.log("abc: ", showData.count[0]['COUNT(*)'])
      let data = {};
      data.statusCode = 200;
      data.showData = showData.agentData;
      data.count = showData.count[0]['COUNT(*)'];
      response.body = JSON.stringify(data)
      console.log({ response });
      callback(null, response);
    }
  }
  catch (error) {
    console.log("ERROR IN CATCH", JSON.stringify(error));
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);

  }

};


function setOffSetAndLimit(event) {
  let pOffset;
  let pLimit;
  if (event["downloadBit"] && event["downloadBit"] === true) {
    pLimit = 80000
    pOffset = 0;
  }
  else {
    pOffset = event['Offset'] ? event["Offset"] : 0;
    pLimit = event['Limit'] ? event["Limit"] : 50;
  }
  return { pLimit, pOffset }

}

function extractFieldValue(fieldData, index) {
  const fieldPart = fieldData[index]?.split(':')[1]?.trim();
  if (!fieldPart) return null;
  return fieldPart.substr(1, fieldPart.length - 2);
}

function parseCommaSeparatedData(dataString) {
  if (!dataString) return [];
  const parts = dataString.split(',');
  const items = [];

  for (let i = 0; i < parts.length; i += 2) {
    const id = parts[i]?.split(':')[1]?.trim() || null;
    const name = extractFieldValue(parts, i + 1);
    items.push({ id, name });
  }

  return items;
}

function buildAgentDataItem(item) {
  const wrapups = parseCommaSeparatedData(item.WrapUpData).map(w => ({ WrapupId: w.id, Name: w.name }));
  const tags = parseCommaSeparatedData(item.ContactTags).map(t => ({ TagId: t.id, Name: t.name }));

  return {
    AgentName: item.AgentName,
    AgentUsername: item.AgentUsername,
    CallStartTime: item.CallStartTime,
    CallEndTime: item.CallEndTime,
    Duration: item.Duration,
    CalledNumber: item.CalledNumber,
    CallingNumber: item.CallingNumber,
    CallRoutedQueue: item.CallRoutedQueue,
    TalkTime: item.TalkTime,
    WorkTime: item.WorkTime,
    HoldTime: item.HoldTime,
    CallType: item.CallType,
    WrapUp: wrapups,
    Tag: tags,
    ContactNotes: item.ContactNotes
  };
}

async function fetchingDataFromDb(UserId, dataObj) {
  try {
    const { source, startDate, endDate, agentIds, queueIds, callType, fetchingOffSetAndLimit } = dataObj;
    let getAgentDetail = `CALL AgentDetail(?,?,?,?,?,?,?);`;
    let field = [startDate, endDate, agentIds, queueIds, callType, fetchingOffSetAndLimit.pLimit, fetchingOffSetAndLimit.pOffset]
    
    let conDB = await rds.createConnectionwithDB(UserId, true, source);
    let result = await rds.getRecordFromRDS(conDB, getAgentDetail, field);
    await rds.endConnection(conDB);
    console.log("AgentStateDetailResult", result);
    let count = result[0];
    console.log({ count });

    const agentData = result.length > 0 ? result[1].map(buildAgentDataItem) : [];

    return { agentData, count };
  } catch (error) {
    console.log("ERROR IN FETCHING DATA FROM DB", error, dataObj);
    throw error;
  }
}
