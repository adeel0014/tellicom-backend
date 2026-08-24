const rds = require("rds")

function parseRequestParams(event) {
  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;
  const getdata = event["getdata"];
  
  console.log("source: ", source);
  
  return { UserId, source, getdata };
}

function aggregateTagCounts(tagData) {
  const obj = {};
  
  for (const item of tagData) {
    if (obj[item.TagId] == undefined) {
      obj[item.TagId] = {
        name: item.Name,
        value: 1
      };
    } else {
      obj[item.TagId].value++;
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

async function fetchTagComparison(UserId, source, getdata) {
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(UserId, true, source);
    const sql = `CALL GetTagsComparison(?)`;
    console.log({ sql });

    const TagComparison = await rds.getRecordFromRDS(conDB, sql, [getdata]);
    await rds.endConnection(conDB);
    console.log("RESULT", TagComparison);
    console.log("RESULT0", TagComparison[0]);
    console.log("RESULT1", TagComparison[1]);

    return TagComparison;
  } catch (error) {
    console.error("Error fetching tag comparison:", error);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    throw error;
  }
}

function processTagData(TagComparison) {
  const currentObj = TagComparison[0].length > 0 ? aggregateTagCounts(TagComparison[0]) : {};
  const previousObj = TagComparison[1].length > 0 ? aggregateTagCounts(TagComparison[1]) : {};
  
  const currentArray = convertToSortedArray(currentObj);
  const previousArray = convertToSortedArray(previousObj);
  
  console.log(currentArray);
  
  return {
    Current: limitToTopTen(currentArray),
    Previous: limitToTopTen(previousArray)
  };
}

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  try {
    const params = parseRequestParams(event);
    const TagComparison = await fetchTagComparison(params.UserId, params.source, params.getdata);
    const body = processTagData(TagComparison);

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
