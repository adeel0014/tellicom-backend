const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

// ─── Helper Functions ─────────────────────────────────────────────────────────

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
 * Check if role exists
 */
const checkRoleExists = async (conDB, roleId) => {
  const checkQuery = `SELECT id, name, is_system FROM Roles WHERE id = ?`;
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
 * Check if role is assigned to any active admin users
 * Soft-deleted users have status = 'DEACTIVATED' — only ACTIVE users block deletion
 */
const checkActiveUserAssignment = async (conDB, roleId) => {
  const checkQuery = `SELECT COUNT(id) AS userCount FROM Admin_Users WHERE role_id = ? AND status = 'ACTIVE'`;
  const result = await rds.getRecordFromRDS(conDB, checkQuery, [roleId]);
  const userCount = parseInt(result?.[0]?.userCount) || 0;

  if (userCount > 0) {
    return {
      isAssigned: true,
      userCount,
      error: {
        statusCode: 409,
        error: 'Conflict',
        message: `Role cannot be deleted because it is assigned to ${userCount} active user(s)`
      }
    };
  }

  return { isAssigned: false, userCount: 0 };
};

/**
 * Delete role permissions then the role itself inside a transaction
 */
const deleteRoleFromDB = async (conDB, roleId) => {
  await conDB.promise().beginTransaction();

  try {
    // Remove all permission associations first (FK constraint)
    await rds.getRecordFromRDS(conDB, `DELETE FROM Role_Permissions WHERE role_id = ?`, [roleId]);

    // Delete the role
    await rds.getRecordFromRDS(conDB, `DELETE FROM Roles WHERE id = ?`, [roleId]);

    await conDB.promise().commit();
    console.log({ roleId, message: "Role and permissions deleted successfully" });
  } catch (err) {
    await conDB.promise().rollback();
    throw err;
  }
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
    CreatedBy: auditData.deletedBy,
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
    console.log("Audit log sent to SQS for role deletion");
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

exports.handler = async (event, _context, callback) => {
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

    // Parse optional audit fields from body
    const rawBody = event.body || '{}';
    const eventBody = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    const { EventType, Module, SubModule, Reason, DeletedBy } = eventBody;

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

    // Block deletion of system roles (is_system = 1)
    if (roleCheck.role.is_system === 1) {
      response.statusCode = 403;
      response.body = JSON.stringify({
        error: 'Forbidden',
        message: `System role '${roleCheck.role.name}' cannot be deleted`
      });
      await rds.endConnection(conDB);
      callback(null, response);
      return;
    }

    // Block deletion if role is assigned to active users
    const assignmentCheck = await checkActiveUserAssignment(conDB, roleId);
    if (assignmentCheck.isAssigned) {
      response.statusCode = assignmentCheck.error.statusCode;
      response.body = JSON.stringify({
        error: assignmentCheck.error.error,
        message: assignmentCheck.error.message,
        userCount: assignmentCheck.userCount
      });
      await rds.endConnection(conDB);
      callback(null, response);
      return;
    }

    // Delete role and its permissions in a transaction
    await deleteRoleFromDB(conDB, roleId);

    // Close database connection
    await rds.endConnection(conDB);
    conDB = null;

    // Send audit event to SQS
    await sendAuditEventToSQS({
      userid: UserId,
      name: roleCheck.role.name,
      deletedBy: DeletedBy || UserId,
      EventType: EventType || 'DELETE',
      Module: Module || 'ROLES_MANAGEMENT',
      SubModule: SubModule || 'ROLES',
      Reason: Reason || `Deleted role: ${roleCheck.role.name}`
    });

    // Return success response
    response.statusCode = 200;
    response.body = JSON.stringify({
      roleId: parseInt(roleId),
      message: "Role has been deleted successfully"
    });
    callback(null, response);

  } catch (error) {
    console.error("Error while deleting role:", error);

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
