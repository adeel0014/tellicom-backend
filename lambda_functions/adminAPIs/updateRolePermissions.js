const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

// ─── Helper Functions ─────────────────────────────────────────────────────────

/**
 * Parse request body from event
 */
const parseEventBody = (event) => {
  return typeof event.body === "string" ? JSON.parse(event.body) : event.body;
};

/**
 * Validate role ID
 */
const validateRoleId = (roleId) => {
  if (!roleId || isNaN(roleId)) {
    return {
      isValid: false,
      error: {
        statusCode: 400,
        error: 'Validation Error',
        message: 'Valid role ID is required'
      }
    };
  }
  return { isValid: true };
};

/**
 * Validate permissions array
 */
const validatePermissions = (permissions) => {
  if (!permissions || !Array.isArray(permissions)) {
    return {
      isValid: false,
      error: {
        statusCode: 400,
        error: 'Validation Error',
        message: 'Permissions must be an array'
      }
    };
  }

  // Support both number (legacy) and { permissionId, permissionType } object
  const invalidPermissions = permissions.filter(p => {
    const id = p?.permissionId ?? p;
    return isNaN(id) || Number(id) <= 0;
  });

  if (invalidPermissions.length > 0) {
    return {
      isValid: false,
      error: {
        statusCode: 400,
        error: 'Validation Error',
        message: 'All permission IDs must be valid positive numbers'
      }
    };
  }

  return { isValid: true };
};

/**
 * Check if role exists
 */
const checkRoleExists = async (conDB, roleId) => {
  const checkQuery = `SELECT id, name FROM Roles WHERE id = ?`;
  const existingRole = await rds.getRecordFromRDS(conDB, checkQuery, [roleId]);

  if (!existingRole || existingRole.length === 0) {
    return {
      exists: false,
      error: {
        statusCode: 404,
        error: 'Not Found',
        message: `Role with ID ${roleId} not found`
      }
    };
  }

  return { exists: true, role: existingRole[0] };
};

/**
 * Verify all permission IDs exist in OmniAdminPermissions
 */
const verifyPermissionsExist = async (conDB, permissions) => {
  // Extract just the IDs — support both number and { permissionId, permissionType }
  const permissionIds = permissions.map(p => p?.permissionId ?? p);

  if (permissionIds.length === 0) {
    return { valid: true, invalidIds: [] };
  }

  const placeholders = permissionIds.map(() => '?').join(',');
  const checkPermissionsQuery = `
    SELECT id FROM OmniAdminPermissions WHERE id IN (${placeholders})
  `;

  const existingPermissions = await rds.getRecordFromRDS(conDB, checkPermissionsQuery, permissionIds);
  const existingIds = existingPermissions.map(p => p.id);
  const invalidIds = permissionIds.filter(id => !existingIds.includes(id));

  if (invalidIds.length > 0) {
    return {
      valid: false,
      invalidIds: invalidIds,
      error: {
        statusCode: 400,
        error: 'Validation Error',
        message: `Invalid permission IDs: ${invalidIds.join(', ')}`
      }
    };
  }

  return { valid: true, invalidIds: [] };
};

/**
 * Delete all existing permissions for a role
 */
const deleteExistingPermissions = async (conDB, roleId) => {
  const deleteQuery = `DELETE FROM Role_Permissions WHERE role_id = ?`;
  await rds.getRecordFromRDS(conDB, deleteQuery, [roleId]);
  console.log({ roleId, message: "Existing permissions deleted" });
};

/**
 * Insert new permissions for a role
 */
const insertNewPermissions = async (conDB, roleId, permissionIds) => {
  if (permissionIds.length === 0) {
    console.log({ roleId, message: "No permissions to insert" });
    return;
  }

  // Remove duplicates — support both number (legacy) and { permissionId, permissionType } object
  const seen = new Set();
  const uniquePermissions = permissionIds.filter(p => {
    const id = p.permissionId ?? p;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  const placeholders = uniquePermissions.map(() => '(?, ?, ?, NOW())').join(', ');
  const values = uniquePermissions.flatMap(p => [
    roleId,
    p.permissionId ?? p,
    p.permissionType ?? 'READ'
  ]);

  const insertQuery = `
    INSERT INTO Role_Permissions (role_id, permission_id, permission_type, created_at) 
    VALUES ${placeholders}
  `;

  await rds.getRecordFromRDS(conDB, insertQuery, values);
  console.log({ roleId, message: "New permissions inserted", count: uniquePermissions.length });
};

/**
 * Send audit event to SQS
 */
const sendAuditEventToSQS = async (auditData) => {
  if (!auditData.EventType || !auditData.Module) {
    return;
  }

  const auditMessage = {
    UserId: auditData.userid,
    DateCreated: new Date().toISOString(),
    Name: auditData.name,
    CreatedBy: auditData.updatedBy,
    EventType: auditData.EventType,
    Module: auditData.Module,
    SubModule: auditData.SubModule,
    Reason: auditData.Reason
  };

  const messageId = `${auditData.Module}_${auditData.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;

  const params = {
    MessageBody: JSON.stringify(auditMessage),
    QueueUrl: process.env.queueUrl,
    MessageGroupId: `${auditData.Module}_${auditData.SubModule}`,
    MessageDeduplicationId: messageId
  };

  try {
    const command = new SendMessageCommand(params);
    await sqs.send(command);
    console.log("Audit log sent to SQS for permissions update");
  } catch (sqsError) {
    console.error("SQS send error:", sqsError);
  }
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

exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const roleId = event.pathParameters?.id;
  const response = rds.response;
  let conDB;

  try {
    // Validate role ID
    const idValidation = validateRoleId(roleId);
    if (!idValidation.isValid) {
      response.statusCode = idValidation.error.statusCode;
      response.body = JSON.stringify({
        error: idValidation.error.error,
        message: idValidation.error.message
      });
      callback(null, response);
      return;
    }

    // Parse request body
    const eventBody = parseEventBody(event);
    const { permissions, EventType, Module, SubModule, Reason, UpdatedBy } = eventBody;

    // Validate permissions
    const permValidation = validatePermissions(permissions);
    if (!permValidation.isValid) {
      response.statusCode = permValidation.error.statusCode;
      response.body = JSON.stringify({
        error: permValidation.error.error,
        message: permValidation.error.message
      });
      callback(null, response);
      return;
    }

    // Create database connection
    conDB = await rds.createConnectionwithDB(UserId, true);

    // Check if role exists
    const roleCheck = await checkRoleExists(conDB, roleId);
    if (!roleCheck.exists) {
      response.statusCode = roleCheck.error.statusCode;
      response.body = JSON.stringify({
        error: roleCheck.error.error,
        message: roleCheck.error.message
      });
      await rds.endConnection(conDB);
      callback(null, response);
      return;
    }

    // Verify all permission IDs exist
    const permissionCheck = await verifyPermissionsExist(conDB, permissions);
    if (!permissionCheck.valid) {
      response.statusCode = permissionCheck.error.statusCode;
      response.body = JSON.stringify({
        error: permissionCheck.error.error,
        message: permissionCheck.error.message
      });
      await rds.endConnection(conDB);
      callback(null, response);
      return;
    }

    // Delete existing permissions and insert new ones (replace operation)
    await deleteExistingPermissions(conDB, roleId);
    await insertNewPermissions(conDB, roleId, permissions);

    // Close database connection
    await rds.endConnection(conDB);
    conDB = null;

    // Send audit event to SQS
    await sendAuditEventToSQS({
      userid: UserId,
      name: roleCheck.role.name,
      updatedBy: UpdatedBy,
      EventType: EventType,
      Module: Module,
      SubModule: SubModule,
      Reason: Reason
    });

    // Return success response
    response.statusCode = 200;
    response.body = JSON.stringify({
      roleId: parseInt(roleId),
      message: "Role permissions have been updated successfully",
      permissionsCount: [...new Set(permissions.map(p => p?.permissionId ?? p))].length
    });
    callback(null, response);

  } catch (error) {
    console.error("Error while updating role permissions:", error);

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
