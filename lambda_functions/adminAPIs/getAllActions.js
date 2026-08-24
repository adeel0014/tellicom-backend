const rds = require("rds");

exports.handler = async (event, context, callback) => {
  let response = rds.response;
  const UserId = event.headers.userid || event.headers.Userid;

  try {
    const query = `SELECT Id,Name,Description,Type,BrowseURL,Title,CreatedBy,CreatedDate,UpdatedBy,UpdatedDate, Channel AS Channels from Action Order by CreatedDate Desc`;
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const result = await rds.getRecordFromRDS(conDB, query);
    response.statusCode = 200;
    response.body = JSON.stringify(result);
    await rds.endConnection(conDB);
  }
  catch (error) {
    console.log("Error in getting actions", {error, userId: event.headers?.userid || null});
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
  }
  finally {
    callback(null, response);
  }
};
