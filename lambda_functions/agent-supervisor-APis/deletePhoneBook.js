const rds = require("rds");


exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log(event);
  
  const UserId = event.headers.userid || event.headers.Userid;
  const phoneBookId = event.queryStringParameters?.id;
  
  if (!phoneBookId) {
    return response(400, "Phone book ID is required in query parameters", rds.response);
  }

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let rds_response = rds.response;

  try {
    // Simple delete based on ID only
    let sql = `DELETE FROM Phone_Book WHERE Id = ?`;
    let sqlFavorite = `DELETE FROM Favourite_Contacts WHERE ContactId = ?`;
    
    let deleteResult = await rds.getRecordFromRDS(conDB, sql, [phoneBookId]);
    await rds.getRecordFromRDS(conDB, sqlFavorite, [phoneBookId]);
    
    if (deleteResult.affectedRows === 0) {
      await rds.endConnection(conDB);
      return response(404, "Phone book entry not found", rds_response);
    }
    
    await rds.endConnection(conDB);
    
    return response(200, "Contact deleted successfully", rds_response);
    
  } catch (err) {
    console.log("ERROR IN DELETE PHONEBOOK:", err);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    return response(500, "Internal server error", rds_response);
  }
};

function response(status, message, response) {
  response.statusCode = status;
  response.body = typeof message === "string" 
    ? JSON.stringify({ message }) 
    : JSON.stringify(message);
  return response;
}