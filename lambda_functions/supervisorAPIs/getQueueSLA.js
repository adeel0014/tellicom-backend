const rds = require('rds');

const parseEventParameter = (value) => {
  return value == "null" || value == undefined || value == "" ? null : value;
};

const aggregateQueueData = (queryResults) => {
  const resp = {};
  for (let item of queryResults) {
    if (resp[item.QueueName] == undefined) {
      resp[item.QueueName] = {
        totalQueued: 1,
        meetsla: item.difference <= 180 ? 1 : 0,
        QueueName: item.QueueName,
        RoutingProfileName: item.RoutingProfileName,
      };
    } else {
      resp[item.QueueName].meetsla += item.difference < 180 ? 1 : 0;
      resp[item.QueueName].totalQueued++;
      resp[item.QueueName].RoutingProfileName = item.RoutingProfileName;
    }
  }
  return resp;
};

const buildSLAResponse = (aggregatedData) => {
  const response = [];
  const queues = Object.keys(aggregatedData);
  queues.forEach((queue) => {
    response.push({
      QueueName: aggregatedData[queue].QueueName,
      RoutingProfile: aggregatedData[queue].RoutingProfileName,
      SLAValue: (aggregatedData[queue].meetsla / aggregatedData[queue].totalQueued) * 100,
    });
  });
  return response;
};

const processQueueSLA = async (conDB, UserName, StartDate, EndDate) => {
  const getid = `CALL TeamReports(?,?,?,?)`;
  const field = [UserName, 'QueueSLA', StartDate, EndDate];

  let queryResults = await rds.getRecordFromRDS(conDB, getid, field);
  console.log('Query Results at 0', queryResults[0]);
  queryResults = queryResults[0];

  if (queryResults.length > 0) {
    const aggregatedData = aggregateQueueData(queryResults);
    console.log("Response:", aggregatedData);
    return buildSLAResponse(aggregatedData);
  }
  return null;
};

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;
  const UserName = parseEventParameter(event["username"]);
  const StartDate = parseEventParameter(event["startdate"]);
  const EndDate = parseEventParameter(event["enddate"]);


  if (UserName === null) {
    context.fail(
      JSON.stringify({
        status: 400,
        message: "Bad Request",
        Body: "User Not found",
      })
    );
    return;
  }

  let conDB = await rds.createConnectionwithDB(UserId, true);

  try {
    const response = await processQueueSLA(conDB, UserName, StartDate, EndDate);
    await rds.endConnection(conDB);
    if (response) {
      callback(null, {
        status: 200,
        message: "success",
        body: response,
      });
    } else {
      callback(null, { status: 404, message: "No Data Found" });
    }
  } catch (error) {
    if (conDB) {
      await rds.endConnection(conDB);
    }
    context.fail(
      JSON.stringify({
        status: error.status || 501,
        message: error.message || "Internal Server Error!",
      })
    );
  }
};