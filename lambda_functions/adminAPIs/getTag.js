const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;

  let conDB = await rds.createConnectionwithDB(UserId,true);

  let CategoryId = event["CategoryId"] ? event.CategoryId : null;
  let sql = `SELECT TagId, Name, Description, CreatedBy, 
        CreatedDate, UpdatedBy, UpdatedDate from Tag WHERE IsDeleted = 0`;
  console.log(CategoryId);
  const result = await rds.getRecordFromRDS(conDB, sql, [CategoryId]);
  console.log("This is the result", result);
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }
  if (result.length > 0) {
    callback(null, {
      status: 200,
      body: result,
    });
  } else {
    context.fail(
      JSON.stringify({
        status: 400,
        body: "Not found",
      })
    );
  }
};
