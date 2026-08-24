const rds = require("rds");

exports.handler = async function (event, context, callback) {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const response = rds.response;

  try {
    // Create database connection
    const conDB = await rds.createConnectionwithDB(UserId, true);

    try {
      // Query to get all roles with count of assigned admin users
      // Note: We need to know the table name for admin users. 
      // Assuming it's 'Admin_Users' or 'Users' table with a role_id column.
      // This query will need to be adjusted based on the actual schema.
      
      // Query with LEFT JOIN to count users assigned to each role
      // Assuming there's a user-role association mechanism
      const getRolesQuery = `
        SELECT 
          r.id,
          r.name,
          r.description,
          r.is_system,
          r.created_at,
          r.updated_at,
          COUNT(DISTINCT au.id) as user_count
        FROM Roles r
        LEFT JOIN Admin_Users au ON au.role_id = r.id AND au.status = 'ACTIVE'
        GROUP BY r.id, r.name, r.description, r.is_system, r.created_at, r.updated_at
        ORDER BY r.created_at DESC
      `;

      let roles = await rds.getRecordFromRDS(conDB, getRolesQuery, []);

      // If Admin_Users table doesn't exist or doesn't have role_id, 
      // fall back to a simpler query without user count
      if (!roles || roles.length === 0) {
        // Try alternative query without JOIN
        const simpleRolesQuery = `
          SELECT 
            r.id,
            r.name,
            r.description,
            r.is_system,
            r.created_at,
            r.updated_at,
            0 as user_count
          FROM Roles r
          ORDER BY r.created_at DESC
        `;
        
        roles = await rds.getRecordFromRDS(conDB, simpleRolesQuery, []);
      }

      console.log({ rolesCount: roles.length });

      // Format response
      const formattedRoles = roles.map(role => ({
        id: role.id,
        name: role.name,
        description: role.description,
        isSystem: role.is_system === 1,
        userCount: parseInt(role.user_count) || 0,
        createdAt: role.created_at,
        updatedAt: role.updated_at
      }));

      response.statusCode = 200;
      response.body = JSON.stringify({
        roles: formattedRoles,
        totalCount: formattedRoles.length
      });

    } catch (err) {
      console.error("Database error:", err);
      
      // Check if error is due to missing Admin_Users table
      if (err.code === 'ER_NO_SUCH_TABLE' || err.message.includes("doesn't exist")) {
        console.log("Admin_Users table not found, returning roles without user count");
        
        // Fallback query without JOIN
        const fallbackQuery = `
          SELECT 
            id,
            name,
            description,
            is_system,
            created_at,
            updated_at
          FROM Roles
          ORDER BY created_at DESC
        `;
        
        const roles = await rds.getRecordFromRDS(conDB, fallbackQuery, []);
        
        const formattedRoles = roles.map(role => ({
          id: role.id,
          name: role.name,
          description: role.description,
          isSystem: role.is_system === 1,
          userCount: 0,
          createdAt: role.created_at,
          updatedAt: role.updated_at
        }));

        response.statusCode = 200;
        response.body = JSON.stringify({
          roles: formattedRoles,
          totalCount: formattedRoles.length,
          note: "User count not available"
        });
      } else {
        response.statusCode = 500;
        response.body = JSON.stringify({
          error: 'Internal Server Error',
          message: err.message
        });
      }
    } finally {
      console.log("Ending connection", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection ended successfully");
    }

  } catch (err) {
    console.error("Handler error:", err);
    response.statusCode = 500;
    response.body = JSON.stringify({
      error: 'Internal Server Error',
      message: err.message
    });
  }

  callback(null, response);
};
