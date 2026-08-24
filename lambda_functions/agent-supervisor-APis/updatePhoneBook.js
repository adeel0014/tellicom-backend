const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log(event);
  
  const UserId = event.headers.userid || event.headers.Userid;
  const agentId = event["requestContext"]["authorizer"]["agentId"];
  
  if (!event.body) {
    return response(400, "Request body is required", rds.response);
  }
  
  let body;
  try {
    body = JSON.parse(event.body);
  } catch (parseError) {
    return response(400, "Invalid JSON in request body", rds.response);
  }
  
  if (!body) {
    return response(400, "Request body cannot be empty", rds.response);
  }

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB);
  let timeNow = await rds.formatTimezone(timezone, new Date());
  let rds_response = rds.response;

  try {
    const { FirstName, LastName, Phone, Description, is_public } = body;
    
    // Get is_public from payload, default to 0 for agent/supervisor
    let isPublic = is_public !== undefined ? is_public : 0;

    if (!body["Id"]) {
      // CREATE operation (No ID provided)
      let CreatedBy = body["CreatedBy"] || agentId;
      
      let sql = `insert into Phone_Book (FirstName, LastName, Phone, Description, CreatedBy, CreatedDate, is_public) values (?,?,?,?,?,?,?)`;
      let field = [FirstName, LastName, Phone, Description, CreatedBy, timeNow, isPublic];
      let result = await rds.getRecordFromRDS(conDB, sql, field);
      
      await rds.endConnection(conDB);
      
      return response(200, {
        status: 200,
        message: "phone book been created successfully",
        body: {
          Id: result.insertId,
          FirstName: field[0],
          LastName: field[1],
          Phone: field[2],
          Description: field[3],
          CreatedBy: field[4],
          CreatedDate: timeNow,
          is_public: field[6],
        },
      }, rds_response);
      
    } else {
      // UPDATE operation
      const { UpdatedBy = agentId, Id } = body;
      
      let sql = `UPDATE Phone_Book SET FirstName=?, LastName=?, Phone=?, Description=?, UpdatedBy=?, UpdatedDate=?, is_public=? WHERE ID=?`;
      let field = [FirstName, LastName, Phone, Description, UpdatedBy, timeNow, isPublic, Id];
      let result = await rds.getRecordFromRDS(conDB, sql, field);
      
      await rds.endConnection(conDB);
      
      let affectedRows = result.affectedRows;
      if (result && affectedRows > 0) {
        return response(200, {
          status: 200,
          message: "Phone book has been updated successfully",
          body: {
            Id: Id,
            FirstName: field[0],
            LastName: field[1],
            Phone: field[2],
            Description: field[3],
            UpdatedBy: field[4],
            UpdatedDate: timeNow,
            is_public: field[6],
          },
        }, rds_response);
      } else {
        return response(404, {
          status: 404,
          message: "Id not found",
          body: null,
        }, rds_response);
      }
    }
    
  } catch (err) {
    console.log("ERROR:", err);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    return response(500, "Database operation error", rds_response);
  }
};

function response(status, message, response) {
  response.statusCode = status;
  response.body = typeof message === "string" 
    ? JSON.stringify({ message }) 
    : JSON.stringify(message);
  return response;
}