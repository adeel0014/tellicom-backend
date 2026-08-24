const rds = require("rds")

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  let conDB = await rds.createConnectionwithDB(UserId,true);
  console.log("CONDB", conDB);
  // allows for using callbacks as finish/error-handlers
  let CategoryId = event["CategoryId"] ? event.CategoryId : null;
  let sql = `SELECT WrapupId, CategoryId, Name, Description, CreatedBy, 
        CreatedDate, UpdatedBy, UpdatedDate from Wrapup_Codes WHERE CategoryId = ? AND IsDeleted = 0`;
  // let TemplateType = event && event['TemplateType'] ? event.TemplateType : null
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
    console.log("Ending Conntion Now");

    callback(null, {
      status: 200,
      body: result,
    });
  } else {
    callback(null, {
      body: result,
    });
  }
};
