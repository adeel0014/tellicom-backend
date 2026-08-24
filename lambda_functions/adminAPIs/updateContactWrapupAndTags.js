const rds = require("rds");

exports.handler = async(event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;

  event = event.body;
  

  /////////////////////////////////////////////////////////////////////////////
  console.log("Events:", event);
  let updateWraupTags = `CALL UpdateContactWrapUpTags(?,?,?,?)`
  let ContactId = event["ContactId"];
  let WrapupsId = event["WrapupsId"];
  let TagsId = event["TagsId"];
  let UpdatedBy = event["UpdatedBy"];
  
  console.log("TagsID", TagsId.toString())
  let Response = {};
  let conDB = await rds.createConnectionwithDB(UserId,true);
  try {
    let update = await rds.getRecordFromRDS(conDB, updateWraupTags, [ContactId,WrapupsId.toString(),TagsId.toString(),UpdatedBy])
    console.log({update});
      if (update.affectedRows > 0) {
        Response = {
          ContactId: ContactId,
          WrapupsId: WrapupsId,
          TagsId: TagsId,
          UpdatedBy: UpdatedBy,
          message: "Wrapup has been updated successfully",
        };
      }
      else {
        context.fail(
          JSON.stringify({
            status: 400,
            message: "Bad Request"
          })
        );
      }
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal Server Error!",
        Body: err,
      })
    );
  }
  finally {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, {
      status:200,
      body:Response
    });
  }
};
