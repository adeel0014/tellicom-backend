const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Event Body", event.body);
  const UserId = event.headers.userid || event.headers.Userid;
  event = JSON.parse(event.body);

  let response = rds.response;
  /////////////////////////////////////////////////////////////////////////////
  let ContactId = event["contactId"];
  let UserName = event["username"];
  let FavouriteType = event["favouriteType"]
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let select = `SELECT ContactId from Favourite_Contacts where contactId = ? and UserId = (SELECT UserId from  Users where UserName=?) AND FavouriteType = ?`;
  let sql = `INSERT into  Favourite_Contacts(ContactId,UserId,FavouriteType) 
              Values(?, (SELECT UserId from  Users where UserName=?),?);`;
  let field = [ContactId, UserName,FavouriteType ];
  try {
    let selResult = await rds.getRecordFromRDS(conDB, select, [ContactId, UserName,FavouriteType]);
    if (selResult.length > 0) {
        response.statusCode = 409;
        response.body = JSON.stringify({message:"Already exists"})
    }else{
      let result = await rds.getRecordFromRDS(conDB, sql, field);
        response.statusCode = 200;
        response.body = JSON.stringify({Id: result.insertId, message: "Favourite has been added successfully"});
    }
  }
  catch (error) {
    console.log("Error in create favourite contact", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
