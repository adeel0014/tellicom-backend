const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const response = rds.response;
  let conDB;

  try {
    // Parse request body
    const eventBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { name, description, is_system, permissions, EventType, Module, SubModule, Reason, CreatedBy } = eventBody;

    // Validate role name
    const validation = validateRoleName(name);
    if (!validation.isValid) {
      response.statusCode = validation.error.statusCode;
      response.body = JSON.stringify({
        error: validation.error.error,
        message: validation.error.message
      });
      callback(null, response);
      return;
    }

    // Create database connection
    conDB = await rds.createConnectionwithDB(UserId, true);

    // Check for duplicate role name
    const duplicateCheck = await checkDuplicateRole(conDB, name);
    if (duplicateCheck.isDuplicate) {
      response.statusCode = duplicateCheck.error.statusCode;
      response.body = JSON.stringify({
        error: duplicateCheck.error.error,
        message: duplicateCheck.error.message
      });
      await rds.endConnection(conDB);
      callback(null, response);
      return;
    }

    // Insert new role
    const roleId = await insertRole(conDB, { name, description, is_system });

    // Associate permissions if provided
    await associatePermissions(conDB, roleId, permissions);

    // Close database connection
    await rds.endConnection(conDB);
    conDB = null;

    // Send audit event to SQS
    await sendAuditEventToSQS({
      userid: UserId,
      name: name,
      createdBy: CreatedBy || UserId,
      EventType: EventType || 'CREATE',
      Module: Module || 'ROLES_MANAGEMENT',
      SubModule: SubModule || 'ROLES',
      Reason: Reason || `Created role: ${name}`
    });

    response.statusCode = 200;
    response.body = JSON.stringify({
      roleId: roleId,
      roleName: name,
      message: "Role has been created successfully"
    });
    callback(null, response);

  } catch (error) {
    console.error("Error while creating Role:", error);

    // Ensure database connection is closed
    if (conDB) {
      await rds.endConnection(conDB);
    }
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({
      message: error.message? error.message: "Internal Server Error",
      error: error
    });
    callback(null, response);
  }
};

/**
 * Validate role name
 */
const validateRoleName = (name) => {
  if (!name || name.trim() === '') {
    return {
      isValid: false,
      error: {
        statusCode: 400,
        error: 'Validation Error',
        message: 'Role name is required'
      }
    };
  }
  return { isValid: true };
};

/**
 * Check if role name already exists in database
 */
const checkDuplicateRole = async (conDB, roleName) => {
  const checkDuplicateQuery = `SELECT id FROM Roles WHERE name = ?`;
  const existingRole = await rds.getRecordFromRDS(conDB, checkDuplicateQuery, [roleName.trim()]);

  if (existingRole && existingRole.length > 0) {
    return {
      isDuplicate: true,
      error: {
        statusCode: 409,
        error: 'Validation Error',
        message: `Role with name '${roleName}' already exists`
      }
    };
  }

  return { isDuplicate: false };
};

/**
 * Insert new role into database
 */
const insertRole = async (conDB, roleData) => {
  const { name, description, is_system } = roleData;

  const createRoleQuery = `
    INSERT INTO Roles (name, description, is_system, created_at, updated_at) 
    VALUES (?, ?, ?, NOW(), NOW())
  `;

  const roleFields = [
    name.trim(),
    description || "",
    is_system ? 1 : 0
  ];

  const createResult = await rds.getRecordFromRDS(conDB, createRoleQuery, roleFields);
  const roleId = createResult.insertId;

  console.log({ roleId, message: "Role created successfully" });

  return roleId;
};

/**
 * Associate permissions with role
 */
const associatePermissions = async (conDB, roleId, permissions) => {
  if (!permissions || !Array.isArray(permissions) || permissions.length === 0) {
    return;
  }

  // Each permission can be { permissionId, permissionType } or just a number (legacy)
  const placeholders = permissions.map(() => '(?, ?, ?, NOW())').join(', ');
  const values = permissions.flatMap(p => [
    roleId,
    p.permissionId ?? p,
    p.permissionType ?? 'READ'
  ]);

  const insertPermissionsQuery = `
    INSERT INTO Role_Permissions (role_id, permission_id, permission_type, created_at) 
    VALUES ${placeholders}
  `;

  await rds.getRecordFromRDS(conDB, insertPermissionsQuery, values);
  console.log({ message: "Permissions associated with role", count: permissions.length });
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
    CreatedBy: auditData.createdBy,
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
    console.log("Audit log sent to SQS for role creation");
  } catch (sqsError) {
    console.error("SQS send error:", sqsError);
  }
};