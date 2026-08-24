const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  try {
    const CategoryId = event["CategoryId"] ? event.CategoryId : null;
    const sql = `SELECT * FROM Template_Messages WHERE CategoryId = ? AND IsDeleted = 0`;
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const result = await rds.getRecordFromRDS(conDB, sql, [CategoryId]);
    await rds.endConnection(conDB);
    if (result.length > 0) {
      callback(null, {
        status: 200,
        body: result,
      });
    } else {
      callback(null, {
        status: 204,
        body: "No Templates Found",
      });
    }
  } catch (err) {
    console.log("Error in getting message templates:", { err, userId: event.headers?.userid || null });
    context.fail(
      JSON.stringify({
        status: 500,
        body: "Internal Server Error!",
      })
    );
  }
};
