const rds = require("rds")
exports.handler = async (event, context, callback) => {
  console.log("Event Body", event.body);
  const UserId = event.headers.userid || event.headers.Userid;


  event = event.body;

  let ContactId = event["ContactId"];
  let Description = event["Description"];
  let UpdateBy = event["UpdateBy"];
  let Response = {};

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)
  let timeNow = await rds.formatTimezone(timezone, new Date());

  let checkSql = `select * from Contact_Notes where ContactId=?`;
  try {
    let checkResult = await rds.getRecordFromRDS(conDB, checkSql, [ContactId]);
    let result;
    if (checkResult.length) {
      let sql = `UPDATE Contact_Notes
SET Description = ?, UpdatedBy = ?, UpdatedDate = ?
WHERE ContactId = ?;`;
      result = await rds.getRecordFromRDS(conDB, sql, [
        Description,
        UpdateBy,
        timeNow,
        ContactId,
      ]);
    }
    else {
      let sql = `INSERT INTO Contact_Notes(ContactId,Description,UpdatedBy,UpdatedDate) VALUES (?,?,?,?)`;
      result = await rds.getRecordFromRDS(conDB, sql, [
        ContactId,
        Description,
        UpdateBy,
        timeNow,
      ]);
    }
    try {
      await rds.endConnection(conDB);
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
    }
    if (result.affectedRows > 0) {
      Response = {
        status: 200,
        Id: result.insertId,
        message: "successs",
      };
    }
    else {
      context.fail(
        JSON.stringify({
          status: 400,
          message: "Bad Request",
          Body: "User Not found",
        })
      );
    }
  }
  catch (err) {
    console.log("Error in update contact notes", err);
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal Server Error!",
        Body: err,
      })
    );
  }
  finally {
    callback(null, Response);
  }
};
