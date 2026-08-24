const rds = require("rds")

function parseRequestParams(event) {
  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;
  const getdata = event["getdata"];
  
  console.log("source: ", source);
  
  return { UserId, source, getdata };
}

function aggregateWrapupCounts(wrapupData) {
  const obj = {};
  
  for (const item of wrapupData) {
    if (obj[item.WrapupId] == undefined) {
      obj[item.WrapupId] = {
        name: item.Name,
        value: 1
      };
    } else {
      obj[item.WrapupId].value++;
    }
  }
  
  return obj;
}

function convertToSortedArray(obj) {
  return Object.keys(obj)
    .map(key => obj[key])
    .sort((a, b) => (a.value < b.value ? 1 : -1));
}

function limitToTopTen(array) {
  return array.length > 10 ? array.slice(0, 10) : array;
}

async function fetchWrapupComparison(UserId, source, getdata) {
  try {
    const sql = `CALL GetWrapUpsComparison(?);`;

    const conDB = await rds.createConnectionwithDB(UserId, true, source);
    const WrapupsComparison = await rds.getRecordFromRDS(conDB, sql, [getdata]);
    await rds.endConnection(conDB);
    console.log({ WrapupsComparison });

    return WrapupsComparison;
  } catch (error) {
    console.error("Error fetching wrapup comparison:", error);
    throw error;
  }
}

function processWrapupData(WrapupsComparison) {
  const currentObj = WrapupsComparison[0].length > 0 ? aggregateWrapupCounts(WrapupsComparison[0]) : {};
  const previousObj = WrapupsComparison[1].length > 0 ? aggregateWrapupCounts(WrapupsComparison[1]) : {};
  
  const currentArray = convertToSortedArray(currentObj);
  const previousArray = convertToSortedArray(previousObj);
  
  return {
    Current: limitToTopTen(currentArray),
    Previous: limitToTopTen(previousArray)
  };
}

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  try {
    const params = parseRequestParams(event);
    const WrapupsComparison = await fetchWrapupComparison(params.UserId, params.source, params.getdata);
    const body = processWrapupData(WrapupsComparison);

    callback(null, {
      status: 200,
      message: "success",
      body
    });
  } catch (error) {
    console.error("Error:", error);
    callback(null, {
      status: error.statusCode || 500,
      message: error.message || "Internal Server Error",
      body: error
    });
  }
};

