const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("Event: ", event);
  const userId = event.headers.userid || event.headers.Userid;

  /////////////////////////////////////////////////////////////////////////////
  let conDB = await rds.createConnectionwithDB(userId,false);
  let Response= [];
  
  let sql = `Select *  from Organization_SMS`;
  try {
    let result = await rds.getRecordFromRDS(conDB, sql);
    console.log(result);
    if(result.length > 0){
      for (const item of result){
        Response.push({
          id:item.Id,
          orgId: item.OrgId,
          auth_token: item.AuthToken,
          sid : item.SID,
          fromNumber: item.FromNumber
        });
      }
    } 
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal server error",
        Id: null,
        body: err,
      })
    );
  }
  
  finally {
      console.log("Ending Connection Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    callback(null, {
      status: 200,
      body: Response
    });
  }
};
