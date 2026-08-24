const rds = require("rds");

// ─── Helper Functions ─────────────────────────────────────────────────────────

/**
 * Get role details by ID
 */
const getRoleDetails = async (conDB, roleId) => {
  const getRoleQuery = `
    SELECT 
      id,
      name,
      description,
      is_system,
      created_at,
      updated_at
    FROM Roles
    WHERE id = ?
  `;

  const roles = await rds.getRecordFromRDS(conDB, getRoleQuery, [roleId]);

  if (!roles || roles.length === 0) {
    return null;
  }

  return roles[0];
};

/**
 * Get permissions associated with a role
 */
const getRolePermissions = async (conDB, roleId) => {
  const getPermissionsQuery = `
    SELECT 
      oap.id,
      oap.module_key,
      oap.module_name,
      oap.description,
      rp.permission_type,
      rp.created_at as assigned_at
    FROM Role_Permissions rp
    INNER JOIN OmniAdminPermissions oap ON rp.permission_id = oap.id
    WHERE rp.role_id = ?
    ORDER BY oap.module_name ASC
  `;

  const permissions = await rds.getRecordFromRDS(conDB, getPermissionsQuery, [roleId]);
  return permissions || [];
};

/**
 * Format role response with permissions
 */
const formatRoleResponse = (role, permissions) => {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    isSystem: role.is_system === 1,
    createdAt: role.created_at,
    updatedAt: role.updated_at,
    permissions: permissions.map(p => ({
      id: p.id,
      moduleKey: p.module_key,
      moduleName: p.module_name,
      description: p.description,
      permissionType: p.permission_type ?? null,
      assignedAt: p.assigned_at
    }))
  };
};

/**
 * Build error response
 */
const buildErrorResponse = (statusCode, error, message) => {
  return {
    statusCode: statusCode,
    body: JSON.stringify({
      error: error,
      message: message
    })
  };
};

// ─── Main Handler ─────────────────────────────────────────────────────────────

exports.handler = async function (event, context, callback) {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const roleId = event.pathParameters?.id;
  const response = rds.response;
  let conDB;

  try {
    // Validate role ID parameter
    if (!roleId || isNaN(roleId)) {
      const errorResponse = buildErrorResponse(400, 'Validation Error', 'Valid role ID is required');
      response.statusCode = errorResponse.statusCode;
      response.body = errorResponse.body;
      callback(null, response);
      return;
    }

    // Create database connection
    conDB = await rds.createConnectionwithDB(UserId, true);

    // Get role details
    const role = await getRoleDetails(conDB, roleId);

    if (!role) {
      const errorResponse = buildErrorResponse(404, 'Not Found', `Role with ID ${roleId} not found`);
      response.statusCode = errorResponse.statusCode;
      response.body = errorResponse.body;
      await rds.endConnection(conDB);
      callback(null, response);
      return;
    }

    // Get role permissions
    const permissions = await getRolePermissions(conDB, roleId);

    // Close database connection
    await rds.endConnection(conDB);
    conDB = null;

    // Format and return response
    const formattedRole = formatRoleResponse(role, permissions);

    response.statusCode = 200;
    response.body = JSON.stringify(formattedRole);
    callback(null, response);

  } catch (error) {
    console.error("Error while fetching role by ID:", error);

    // Ensure database connection is closed
    if (conDB) {
      try {
        await rds.endConnection(conDB);
      } catch (closeError) {
        console.error("Error closing database connection:", closeError);
      }
    }

    const errorResponse = buildErrorResponse(500, 'Internal Server Error', error.message);
    response.statusCode = errorResponse.statusCode;
    response.body = errorResponse.body;
    callback(null, response);
  }
};
