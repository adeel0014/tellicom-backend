const rds = require("rds");
exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Event Body", event.body);
  const UserId = event.headers.userid || event.headers.Userid;
  event = JSON.parse(event.body);

  /////////////////////////////////////////////////////////////////////////////
  let Id = event["Id"];
  let conDB = await rds.createConnectionwithDB(UserId, true);

  let sql = `Delete from Favourite_Contacts where Id =? OR ContactId =?`;
  let field = [Id, Id];
  let response = rds.response;

  try {
    let result = await rds.getRecordFromRDS(conDB, sql, field);
    if (result.affectedRows > 0) {
      response.statusCode = 200;
      response.body = JSON.stringify({status:200 ,message:"Agent excluded from favourite list"});
    }
    else {
      response.statusCode = 400;
      response.body = JSON.stringify({status: 400,message:"Item doesn't exist in the database"});
    }
  }
  catch (error) {
    console.log("Error in delete favourite contacts", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
