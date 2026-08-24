const rds = require("rds");

exports.handler = async (event, context, callback) => {
  let response = rds.response;
  try {
    console.log("Events:", event);
    let UserId = event.pathParameters.customerid;
    let res;
    let conDB = await rds.createConnectionwithDB('omningage', false);

    let sql = `SELECT * from Master_Configuration where AWSCustomerID = ?`;
    const result = await rds.getRecordFromRDS(conDB, sql, [UserId]);

    let select = `SELECT ExpiryDate from OmniCustomerDetails where AWSCustomerID = ?`;
    const selectDate = await rds.getRecordFromRDS(conDB, select, [UserId]);
    await rds.endConnection(conDB);
    let expiryDate = selectDate[0].ExpiryDate;
    expiryDate = expiryDate != null ? `${expiryDate.getFullYear()}-${expiryDate.getMonth() + 1}-${expiryDate.getDate()}` : null;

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
          AISuggestion: item.AISuggestion,
          OmniManagedAiApi: item.OmniManagedAiApi,
          SubscriptionType: item.SubscriptionType,
          Evaluations: item.Evaluations,
          InternalCalling: item.InternalCalling,
          TaskManagement: item.TaskManagement,
          Twitter: item.Twitter,
          CasesManagement: item.CasesManagement,
          ContextSummary: item.ContextSummary,
          AIFeatures: item.AIFeatures,
          ProductFeedback: item.ProductFeedback
        };
      }
      response.statusCode = 200;
      response.body = JSON.stringify(res);
      callback(null, response);
    }
  } catch (error) {
    console.log("Error getting master configuration:", { error, event });
    response.statusCode = 500;
    response.body = JSON.stringify({ message: "Internal Server Error" });
    callback(null, response);
  }
};
 