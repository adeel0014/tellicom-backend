const rds = require("rds");

const parseEventParameter = (value) => {
  return value == "null" || value == undefined || value == "" ? null : value;
};

const aggregateWrapupData = (results) => {
  const obj = {};
  if (results.length > 0) {
    for (const item of results) {
      if (obj[item.WrapupId] == undefined) {
        obj[item.WrapupId] = {
          name: item.Name,
          value: 1,
        };
      } else {
        obj[item.WrapupId].value++;
      }
    }
  }
  return obj;
};

const convertToArray = (obj) => {
  const responsearray = [];
  const keys = Object.keys(obj);
  for (const key of keys) {
    responsearray.push(obj[key]);
  }
  return responsearray;
};

const sortAndLimitResults = (responsearray) => {
  const sorted = responsearray.sort((a, b) => a.value < b.value ? 1 : -1);
  if (sorted.length > 10) {
    const finalResponse = [];
    for (let i = 0; i < 10; i++) {
      finalResponse.push(sorted[i]);
    }
    return finalResponse;
  }
  return sorted;
};

const processWrapupData = async (UserId, UserName, StartDate, EndDate) => {
  try {
    const sql = `CALL TeamReports(?,?,?,?)`;
    const field = [UserName, 'WrapupData', StartDate, EndDate];
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const result = await rds.getRecordFromRDS(conDB, sql, field);
    await rds.endConnection(conDB);
    console.log('result', result[0]);

    const aggregated = aggregateWrapupData(result[0]);
    const responsearray = convertToArray(aggregated);

    console.log(responsearray);
    return sortAndLimitResults(responsearray);
  } catch (error) {
    console.error("Error processing wrapup data:", error);
    throw error;
  }
};

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  try {
    const UserId = event.headers.userid || event.headers.Userid;
    const UserName = parseEventParameter(event["username"]);
    const StartDate = parseEventParameter(event["startdate"]);
    const EndDate = parseEventParameter(event["enddate"]);

    console.log("User:", UserName);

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


    const body = await processWrapupData(UserId, UserName, StartDate, EndDate);
    callback(null, {
      status: 200,
      body: body,
    });
  } catch (error) {
    console.error("Error processing wrapup data:", error, event);
    callback(null, {
      status: error.statusCode || 500,
      message: error.message || "Internal Server Error"
    });
  }
};
