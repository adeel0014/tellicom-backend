const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  /////////////////////////////////////////////////////////////////////////////
  let FavouriteId =
    event["favouriteid"] == "null" ||
    event["favouriteid"] == undefined ||
    event["favouriteid"] == "" ?
    null :
    event["favouriteid"];

  let conDB = await rds.createConnectionwithDB(UserId,true);
  let query = `DELETE FROM IE_Favourite_Filters WHERE Id=?`;
  let Response;
  try {
    let response = await rds.getRecordFromRDS(conDB, query, [FavouriteId]);
    if (response.affectedRows > 0) {
      Response = {
        status: 200,
        message: "Deleted Successfully",
        body: response,
      };
    }
    else {
      try {
        console.log("Ending SECOND Conntion Now", conDB.threadId);
        await rds.endConnection(conDB);
        console.log("Connection Ended Successfully");
      }
      catch (err) {
        console.log("ERROR IN END CONNECTON", err);
        console.log("THREADiD", conDB.threadId);
      }
      context.fail(
        JSON.stringify({
          status: 400,
          message: "Item doesn't exist in the database",
          body: response,
        })
      );
    }
  }
  catch (err) {
    let errorMsg = "An error occurred while deleting data from the Database!";
    context.fail(
      JSON.stringify({
        status: 501,
        message: errorMsg,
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
  }
  return Response;
};
