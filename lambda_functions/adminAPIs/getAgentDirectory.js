const rds = require("rds")

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;

  const UserId = event.headers.userid || event.headers.Userid;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let Contacts = [];
  try {
    const sql = `SELECT pb.* FROM Phone_Book as pb
                 WHERE pb.is_public = 1 ORDER BY Id DESC`;
    const field = [];
    const result = await rds.getRecordFromRDS(conDB, sql, field);
    
    await rds.endConnection(conDB);
    
    if (result.length > 0) {
      for (const item of result) {
        Contacts.push({
          Id: item.Id,
          FirstName: item.FirstName,
          LastName: item.LastName,
          Name: item.FirstName + " " + item.LastName,
          Phone: item.Phone,
          Description: item.Description,
          CreatedBy: item.CreatedBy,
          CreatedDate: item.CreatedDate,
          UpdatedBy: item.UpdatedBy,
          UpdatedDate: item.UpdatedDate,
          is_public: item.is_public,
        });
      }
    }
    
    callback(null, Contacts);
  }
  catch (error) {
    console.log("Error while getting agent directory:", { error, UserId });
    await rds.endConnection(conDB);
    callback(error);
  }
};
