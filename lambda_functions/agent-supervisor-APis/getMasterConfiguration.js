const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("Events:", event);
  let UserId = event.pathParameters.customerid;
  let res;
  let conDB = await rds.createConnectionwithDB('omningage', false);

  let sql = `SELECT * from Master_Configuration where AWSCustomerID = ?`;
  const result = await rds.getRecordFromRDS(conDB, sql, [UserId]);

  let select = `SELECT ExpiryDate from OmniCustomerDetails where AWSCustomerID = ?`;
  const selectDate = await rds.getRecordFromRDS(conDB, select, [UserId]);
  let expiryDate = selectDate[0].ExpiryDate;
  expiryDate = expiryDate != null ? `${expiryDate.getFullYear()}-${expiryDate.getMonth()+1}-${expiryDate.getDate()}` : null;
  try {
    console.log("Ending second connection atm", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  }
  catch (err) {
    console.log("ERROR while ending connection", err);
    console.log("ThreadId", conDB.threadId);
  }

  if (result.length > 0) {

    for (const item of result) {
      console.log(item);
      res = {
        AWSCustomerID: item.AWSCustomerID,
        Id: item.Id,
        IQ: item.IQ,
        IqType: item.IqType,
        ConnectAdmin: item.ConnectAdmin,
        MSTeams: item.MSTeams,
        Email: item.Email,
        VideoCalling: item.VideoCalling,
        Facebook: item.Facebook,
        Whatsapp: item.Whatsapp,
        Wallboard: item.Wallboard,
        ExpiryDate: expiryDate,
        InternalChat: item.InternalChat,
        SMS: item.SMS,
        CrmLite: item.CrmLite,
        ProductFeedback: item.ProductFeedback
      };
    }
    let response = rds.response;
    response.body = JSON.stringify(res);
    callback(null, response);
    console.log("Query is ended");
  }
};
