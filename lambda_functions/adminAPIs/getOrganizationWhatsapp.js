const rds = require("rds");
exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;

  /////////////////////////////////////////////////////////////////////////////
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let Response= [];
  
  let DDIData = `Select *  from Organization_Whatsapp`;
  try {
    let getDDI = await rds.getRecordFromRDS(conDB, DDIData);
    console.log(getDDI);
    if(getDDI.length > 0){
      for (const item of getDDI){
        Response.push({
          Id:item.Id,
          OrgId: item.OrgId,
          API_Key: item.API_Key,
          ContactFlowId : item.ContactFlowId,
          WhatsappToNumber: item.WhatsappToNumber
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
