const rds = require('rds');
exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let Name =
    event["username"] == "null" ||
    event["username"] == undefined ||
    event["username"] == "" ?
    null :
    event["username"];
  if (Name == null) {
    callback(null, {
      status: 404,
      body: "Not Found",
    });
  }


  let sql;
  let Response;
  let conDB = await rds.createConnectionwithDB(UserId, true);
  // let timezone = await rds.getTimezone(conDB)
  let startTime =event["datetime"];
  let endTime = event["time"];
  try {
    sql = `CALL TeamReports(?,?,?,?)`;
    const segObjforscore = {};
    let response = await rds.getRecordFromRDS(conDB, sql, [Name, 'NpsScore', startTime, endTime]);
    console.log({ response });
    response = response[0];
    let sum = 0;
    // total Records Found
    sum = response.length;
    //
    response.forEach((r) => {
      if (r.QueueName)
        if (r.Score >= 0 && r.Score <= 10)
          if (segObjforscore[r.QueueName] == undefined) {
            segObjforscore[r.QueueName] = [];
            segObjforscore[r.QueueName].push(r.Score);
          }
      else {
        segObjforscore[r.QueueName].push(r.Score);
      }
    });

    let keys = Object.keys(segObjforscore);
    const map = {};
    let scorebreak = [];
    keys.forEach((k) => {
      const reducedMap = segObjforscore[k].reduce(function(prev, cur) {
        prev[cur] = (prev[cur] || 0) + 1;
        console.log("PREV", prev);
        return prev;
      }, {});
      map[k] = reducedMap;
      scorebreak.push({
        name: k,
        values: reducedMap,
      });
    });

    const counter = {};
    let offered = [];
    response.forEach(function(obj) {
      const key = obj.QueueName;
      counter[key] = (counter[key] || 0) + 1;
    });

    for (const [key, value] of Object.entries(counter)) {
      offered.push({ QueueName: `${key}`, Count: `${value}` });
    }

    Response = {
      status: 200,
      message: "success",
      TotalNumberOfCalls: sum,
      NumberOfOfferedCalls: offered,
      ScoreBreakdown: scorebreak,
    };
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal Server Error",
        body: err,
      })
    );
  }
  finally {
    try {
      console.log("Ending SECOND Conntion Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
      console.log("THREADiD", conDB.threadId);
    }
    callback(null, Response);
  }
};
