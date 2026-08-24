const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;

  /////////////////////////////////////////////////////////////////////////////
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let Response = [];

  let DDIData = `Select Id, OrgId,ImapHostName,SmtpHostName,ImapPort,SmtpPort,UserName,DefaultEmail,TLS,EmailContactFlowId,
  TenantId,ClientId,ClientSecret,ServiceProvider from Organization_Email`
  try {
    let getDDI = await rds.getRecordFromRDS(conDB, DDIData)
    console.log(getDDI);
    if (getDDI.length > 0) {
      for (const item of getDDI) {
        Response.push({
          Id: item.Id,
          OrgId: item.OrgId,
          ImapHostName: item.ImapHostName,
          SmtpHostName: item.SmtpHostName,
          ImapPort: item.ImapPort,
          SmtpPort: item.SmtpPort,
          DefaultEmail: item.DefaultEmail,
          TLS: item.TLS,
          contactflowid: item.EmailContactFlowId,
          ServiceProvider: item.ServiceProvider,
          TenantId: item.TenantId,
          ClientId: item.ClientId,
          ClientSecret: item.ClientSecret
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
