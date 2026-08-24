const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { CognitoIdentityProviderClient, AdminUpdateUserAttributesCommand } = require("@aws-sdk/client-cognito-identity-provider");
const rds = require("rds");

const sqs = new SQSClient();
const cognito = new CognitoIdentityProviderClient();

const sendAuditEventToSQS = async (data) => {
    if (!data.EventType || !data.Module) return;
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    try {
        await sqs.send(new SendMessageCommand({
            MessageBody: JSON.stringify({
                UserId:      data.userid,
                DateCreated: new Date().toISOString(),
                Name:        data.name,
                CreatedBy:   data.updatedBy,
                EventType:   data.EventType,
                Module:      data.Module,
                SubModule:   data.SubModule,
                Reason:      data.Reason
            }),
            QueueUrl:               process.env.queueUrl,
            MessageGroupId:         `${data.Module}_${data.SubModule}`,
            MessageDeduplicationId: messageId
        }));
    } catch (sqsError) {
        console.error("[updateAdminUser] SQS send error:", sqsError);
    }
};

const validateInputs = (UserId, adminUserId, body) => {
    if (!UserId)                            return 'userid header is required';
    if (!adminUserId || isNaN(adminUserId)) return 'Valid user ID is required in path';
    const { firstName, phoneNumber, roleId, email } = body;
    if (firstName === undefined && phoneNumber === undefined && roleId === undefined && email === undefined)
        return 'At least one of firstName, phoneNumber, roleId, or email is required';
    if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return 'Invalid email format';
    return null;
};

const fetchAndValidateUser = async (conDB, adminUserId, roleId, email) => {
    const userRows = await rds.getRecordFromRDS(
        conDB,
        `SELECT id, cognito_username, email, first_name, phone_number, role_id FROM Admin_Users WHERE id = ?`,
        [adminUserId]
    );
    if (!userRows?.length)
        return { statusCode: 404, message: `Admin user with ID ${adminUserId} not found` };

    if (roleId !== undefined) {
        const roleRows = await rds.getRecordFromRDS(conDB, `SELECT id FROM Roles WHERE id = ?`, [roleId]);
        if (!roleRows?.length)
            return { statusCode: 404, message: `Role with ID ${roleId} not found` };
    }
    return { user: userRows[0] };
};

const buildUpdateQuery = (adminUserId, { firstName, phoneNumber, roleId, email }) => {
    const updates = [];
    const params  = [];
    if (firstName   !== undefined) { updates.push('first_name = ?');   params.push(firstName); }
    if (phoneNumber !== undefined) { updates.push('phone_number = ?'); params.push(phoneNumber); }
    if (roleId      !== undefined) { updates.push('role_id = ?');      params.push(roleId); }
    if (email       !== undefined) { updates.push('email = ?');        params.push(email); }
    updates.push('updated_at = NOW()');
    params.push(adminUserId);
    return { sql: `UPDATE Admin_Users SET ${updates.join(', ')} WHERE id = ?`, params };
};

exports.handler = async (event, _context, callback) => {
    console.log("[updateAdminUser] Event:", event);
    const response = rds.response;
    let conDB;

    try {
        const UserId      = event.headers.userid || event.headers.Userid;
        const adminUserId = event.pathParameters?.id;
        const rawBody     = event.body || '{}';
        const body        = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
        const { firstName, phoneNumber, roleId, email, UpdatedBy, EventType, Module, SubModule, Reason, ConfigName } = body;

        const validationError = validateInputs(UserId, adminUserId, body);
        if (validationError) {
            response.statusCode = 400;
            response.body = JSON.stringify({ error: 'Validation Error', message: validationError });
            callback(null, response);
            return;
        }

        conDB = await rds.createConnectionwithDB(UserId, true);
        const { user, statusCode, message } = await fetchAndValidateUser(conDB, adminUserId, roleId, email);

        if (!user) {
            await rds.endConnection(conDB);
            response.statusCode = statusCode;
            response.body = JSON.stringify({ error: statusCode === 404 ? 'Not Found' : 'Conflict', message });
            callback(null, response);
            return;
        }

        const { sql, params } = buildUpdateQuery(adminUserId, { firstName, phoneNumber, roleId, email });
        await rds.getRecordFromRDS(conDB, sql, params);
        await rds.endConnection(conDB);
        conDB = null;

        const cognitoAttrs = [];
        if (email       !== undefined) cognitoAttrs.push({ Name: 'email',        Value: email });
        if (firstName   !== undefined) cognitoAttrs.push({ Name: 'name',         Value: firstName });
        if (phoneNumber !== undefined) cognitoAttrs.push({ Name: 'phone_number', Value: phoneNumber });
        if (cognitoAttrs.length) {
            await cognito.send(new AdminUpdateUserAttributesCommand({
                UserPoolId:     process.env.cognitoUserPoolId,
                Username:       user.cognito_username,
                UserAttributes: cognitoAttrs
            }));
        }

        await sendAuditEventToSQS({
            userid:    UserId,
            name:      ConfigName || user.email,
            updatedBy: UpdatedBy || UserId,
            EventType: EventType || 'UPDATE',
            Module:    Module    || 'USER_MANAGEMENT',
            SubModule: SubModule || 'ADMIN_USERS',
            Reason:    Reason    || `Admin user updated: ${user.email}`
        });

        response.statusCode = 200;
        response.body = JSON.stringify({ message: 'Admin user updated successfully', id: parseInt(adminUserId) });
        callback(null, response);

    } catch (error) {
        console.error("[updateAdminUser] Error:", error);
        if (conDB) { try { await rds.endConnection(conDB); } catch (_) {} }
        response.statusCode = 500;
        response.body = JSON.stringify({ error: 'Internal Server Error', message: error.message });
        callback(null, response);
    }
};
