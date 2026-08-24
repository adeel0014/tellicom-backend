const rds = require("rds")

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Event:", JSON.stringify(event, null, 2));

  const UserId = event.headers.userid || event.headers.Userid;
  const agentId = event["requestContext"]["authorizer"]["userName"];
  const dataType = event.queryStringParameters?.type; 
  let rds_response = rds.response;
  let Contacts = [];
  let conDB;

  console.log("UserId:", UserId, "AgentId:", agentId, "DataType:", dataType);

  if (!UserId) {
    return response(400, "userid header is required", rds_response);
  }

  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
  } catch (dbError) {
    console.log("Database connection error:", dbError);
    return response(500, "Database connection failed", rds_response);
  }
  
  try {
    let sql, field;
    
    if (dataType === '0') {
      // Only own private entries (is_public = 0 AND CreatedBy = current_user)
      sql = `SELECT pb.*, fc.Id as FavouriteId FROM Phone_Book as pb
             left outer join Favourite_Contacts as fc on pb.Id = fc.ContactId 
             WHERE pb.is_public = 0 AND pb.CreatedBy = ? ORDER BY pb.Id DESC`;
      field = [agentId];
    } else {
      // Default: public + own private (type=1) - Own entries first, then admin/public
      sql = `SELECT pb.*, fc.Id as FavouriteId FROM Phone_Book as pb
             left outer join Favourite_Contacts as fc on pb.Id = fc.ContactId 
             WHERE (pb.is_public = 1 OR (pb.is_public = 0 AND pb.CreatedBy = ?)) 
             ORDER BY (pb.CreatedBy = ?) DESC, pb.Id DESC`;
      field = [agentId, agentId];
    }
    const result = await rds.getRecordFromRDS(conDB, sql, field);
    if (result.length > 0) {
      for (const item of result) {
        Contacts.push({
          Id: item.Id,
          FavouriteId: item.FavouriteId,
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
    
    await rds.endConnection(conDB);
    return response(200, Contacts, rds_response);
  }
  catch (error) {
    console.log("Error while getting agent directory:", { error: error.message, stack: error.stack, UserId, agentId });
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
};

