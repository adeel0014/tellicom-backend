const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Event ", event);

  let UserId = event?.headers?.userid;
  event = event.body;

  /////////////////////////////////////////////////////////////////////////////
    let UserName =
      event["UserName"] == "null" ||
      event["UserName"] == undefined ||
      event["UserName"] == ""
        ? null
        : event["UserName"];
    let isPublic =
      event["IsPublic"] === "null" ||
      event["IsPublic"] === undefined ||
      event["IsPublic"] === ""
        ? null
        : event["IsPublic"];
    let FilterName =
      event["FilterName"] == "null" ||
      event["FilterName"] == undefined ||
      event["FilterName"] == ""
        ? null
        : event["FilterName"];
    let FilterValue =
      event["FilterValue"] == "null" ||
      event["FilterValue"] == undefined ||
      event["FilterValue"] == ""
        ? null
        : event["FilterValue"];

    let conDB = await rds.createConnectionwithDB(UserId,true);
    let query = `INSERT INTO IE_Favourite_Filters(FilterName,FilterValue,UserName,IsPublic)
    VALUES(?,?,?,?)`;
    let Response;
    try {
      let response = await rds.getRecordFromRDS(conDB, query, [
        FilterName,
        FilterValue,
        UserName,
        isPublic,
      ]);

      Response = {
        status: 200,
        message: "Inserted Successfully",
        body: response,
      };
    } catch (err) {
      const isDuplicateEntry = err?.code === "ER_DUP_ENTRY";
      const statusCode = isDuplicateEntry ? 200 : 501;
      const errorMsg = isDuplicateEntry
        ? `${FilterName} already exists. Enter unique name.`
        : "An error occurred while inserting data into the Database!";
      context.fail(
        JSON.stringify({
          status: statusCode,
          message: errorMsg,
          body: err,
        })
      );
    } finally {
      try {
        console.log("Ending SECOND Conntion Now", conDB.threadId);
        await rds.endConnection(conDB);
        console.log("Connection Ended Successfully");
      } catch (err) {
        console.log("ERROR IN END CONNECTON", err);
        console.log("THREADiD", conDB.threadId);
      }
    }
    return Response;
};

