const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  /////////////////////////////////////////////////////////////////////////////
  let Category = [];
  let Tag = [];
  let Wrapup_Codes = [];
  let result = []
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let sql = `Select CategoryId, Name, Description, CreatedBy, CreatedDate, UpdatedBy, UpdatedDate from Category where IsDeleted = ? ORDER BY CategoryId DESC;`;
  // allows for using callbacks as finish/error-handlers
  result.push(await rds.getRecordFromRDS(conDB, sql, [0]));
  sql = "Select TagId, Name as TName, Description as TDescription, CreatedBy as TCreatedBy, CreatedDate as TCreatedDate, UpdatedBy as TUpdatedBy, UpdatedDate as TUpdatedDate from Tag where IsDeleted = ? ORDER BY TagId DESC;"
  result.push(await rds.getRecordFromRDS(conDB, sql, [0]));
  sql = `Select WrapupId, CategoryId as WCategoryId, Name as WName, Description as WDescription, CreatedBy as WCreatedBy, CreatedDate as WCreatedDate, UpdatedBy as WUpdatedBy, DATE_FORMAT(Wrapup_Codes.UpdatedDate, "%Y-%m-%d %H:%i:%s") as WUpdatedDate from Wrapup_Codes where IsDeleted = ? ORDER BY WName ASC`
  result.push(await rds.getRecordFromRDS(conDB, sql, [0]));
  try {
    console.log("Query result", result);
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }

  console.log("Here are the results::", result);
  if (result.length > 0) {
    let categoryResults = result[0];
    let tagResults = result[1];
    let wrapupResults = result[2];
    categoryResults.forEach((item) => {
      let Wrapup = [];
      wrapupResults.forEach((wrapup) => {
        console.log("wrapups-categoreis:", { item, wrapup });
        if (wrapup.WCategoryId === item.CategoryId) {
          Wrapup.push(wrapup.WrapupId);
        }
      });
      Category.push({
        CategoryId: item.CategoryId,
        Name: item.Name,
        Description: item.Description,
        CreatedBy: item.CreatedBy,
        CreatedDate: item.CreatedDate,
        UpdatedBy: item.UpdatedBy,
        UpdatedDate: item.UpdatedDate,
        Wrapup: Wrapup,
      });
    });
    tagResults.forEach((item) => {
      Tag.push({
        TagId: item.TagId,
        Name: item.TName,
        Description: item.TDescription,
        CreatedBy: item.TCreatedBy,
        CreatedDate: item.TCreatedDate,
        UpdatedBy: item.TUpdatedBy,
        UpdatedDate: item.TUpdatedDate,
      });
    });
    wrapupResults.forEach((item) => {
      Wrapup_Codes.push({
        WrapupId: item.WrapupId,
        CategoryId: item.WCategoryId,
        Name: item.WName,
        Description: item.WDescription,
        CreatedBy: item.WCreatedBy,
        CreatedDate: item.WCreatedDate,
        UpdatedBy: item.WUpdatedBy,
        UpdatedDate: item.WUpdatedDate,
      });
    });
    callback(null, {
      Categories: Category,
      Tags: Tag,
      Wrapup_Codes: Wrapup_Codes,
    });
  }
  callback(null, {
    Categories: Category,
    Tags: Tag,
    Wrapup_Codes: Wrapup_Codes,
  });
};