const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  let UserName = event["username"];
  const UserId = event.headers.userid || event.headers.Userid;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let response = {};
  // allows for using callbacks as finish/error-handlers
  let sql = `SELECT v.Id as id, v.VariableName, v.Label, v.DisplayName as displayName, v.IsDeleted as isDeleted,v.SubstitutableCustomVariable as substitutableCustomVariable, v.UpdatedBy as updatedBy FROM Variable_Layout v`;
  let field = [UserName];
  const result = await rds.getRecordFromRDS(conDB, sql, field);
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  }
  catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }
  if (result.length > 0) {
    response["data"] = result;

    callback(null, {
      status: 200,
      message: "success",
      body: response,
    });
    console.log("Query is ended");
  }
  else {
    callback(null, {
      status: 404,
      message: "No data found",
      body: null,
    });
  }
};
