
const {
    CognitoIdentityProviderClient,
    AdminCreateUserCommand,
    AdminDeleteUserCommand,
    AdminGetUserCommand
} = require("@aws-sdk/client-cognito-identity-provider");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient({ region: process.env.AWS_REGION });
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const CryptoJS = require("rds/node_modules/crypto-js");

// Cognito client — SaaS account, env vars
const cognitoClient = new CognitoIdentityProviderClient({
    region: process.env.cognito_region
});
const USER_POOL_ID = process.env.cognitoUserPoolId;

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------
const schema = Joi.object({
    userid:          Joi.string().required(),
    email:           Joi.string().email().required(),
    cognito_username: Joi.string().max(128).required(),
    firstName:       Joi.string().max(100).optional().allow('', null),
    phoneNumber:     Joi.string().max(20).required(),
    roleId:          Joi.number().integer().positive().required(),
    EventType:       Joi.string().optional(),
    Module:          Joi.string().optional(),
    SubModule:       Joi.string().optional(),
    Reason:          Joi.string().optional(),
    CreatedBy:       Joi.string().optional(),
    configName:      Joi.string().optional().allow('', null)
}).unknown(true);

// ---------------------------------------------------------------------------
// Generate temporary password (uppercase, lowercase, digit, special char)
// ---------------------------------------------------------------------------
const generateTemporaryPassword = () => {
    const upper   = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lower   = 'abcdefghijklmnopqrstuvwxyz';
    const digits  = '0123456789';
    const special = '!@#$%^&*';
    const all     = upper + lower + digits + special;
    const password = [
        upper[Math.floor(Math.random() * upper.length)],
        lower[Math.floor(Math.random() * lower.length)],
        digits[Math.floor(Math.random() * digits.length)],
        special[Math.floor(Math.random() * special.length)]
    ];
    for (let i = 4; i < 12; i++) {
        password.push(all[Math.floor(Math.random() * all.length)]);
    }
    password.sort(() => Math.random() - 0.5);
    return password.join('');
};

// ---------------------------------------------------------------------------
// Get AdminTenantId from OmniCustomerDetails
// ---------------------------------------------------------------------------
const getAdminTenantId = async (userid) => {
    let con;
    try {
        const awsCustomerId = CryptoJS.AES.decrypt(userid, 'awslambda-aes-encryption-key').toString(CryptoJS.enc.Utf8);
        con = await rds.createConnectionwithDB('omningage', false);
        const rows = await rds.getRecordFromRDS(
            con,
            `SELECT AdminTenantId FROM UserAccounts.OmniCustomerDetails WHERE AWSCustomerID = ?`,
            [awsCustomerId]
        );
        return rows?.[0]?.AdminTenantId || '';
    } catch (err) {
        console.error('[createAdminUserV2] Failed to fetch AdminTenantId:', err.message);
        return '';
    } finally {
        if (con) await rds.endConnection(con);
    }
};

// ---------------------------------------------------------------------------
// Check if username already exists in Cognito
// ---------------------------------------------------------------------------
const checkCognitoUserExists = async (username) => {
    try {
        await cognitoClient.send(new AdminGetUserCommand({
            UserPoolId: USER_POOL_ID,
            Username: username
        }));
        return true;
    } catch (err) {
        if (err.name === 'UserNotFoundException') return false;
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Create Cognito user — Cognito auto-generates and emails the temp password
// ---------------------------------------------------------------------------
const createCognitoUser = async ({ email, firstName, cognitoUsername, tenantId, newUserId, phoneNumber }) => {
    const tempPassword = generateTemporaryPassword();

    const command = new AdminCreateUserCommand({
        UserPoolId: USER_POOL_ID,
        Username: cognitoUsername || email,
        UserAttributes: [
            { Name: 'email',           Value: email },
            { Name: 'email_verified',  Value: 'true' },
            { Name: 'name',            Value: firstName || '' },
            { Name: 'phone_number',    Value: phoneNumber || '' },
            { Name: 'custom:roles',    Value: 'admin,iq' },
            { Name: 'custom:TenantId', Value: tenantId || '' },
            { Name: 'custom:UserId',   Value: newUserId || '' }
        ],
        TemporaryPassword: tempPassword,
        DesiredDeliveryMediums: ['EMAIL']
    });

    const result = await cognitoClient.send(command);
    return { cognitoUsername: result.User.Username };
};

// ---------------------------------------------------------------------------
// Rollback Cognito user if DB insert fails
// ---------------------------------------------------------------------------
const rollbackCognitoUser = async (cognitoUsername) => {
    try {
        await cognitoClient.send(new AdminDeleteUserCommand({
            UserPoolId: USER_POOL_ID,
            Username: cognitoUsername
        }));
        console.log("[createAdminUserV2] Cognito user rolled back:", cognitoUsername);
    } catch (err) {
        console.error("[createAdminUserV2] Rollback failed:", err.message);
    }
};

// ---------------------------------------------------------------------------
// Pre-flight DB checks — returns error object or null
// ---------------------------------------------------------------------------
const runPreflightChecks = async (conDB, { email, roleId }) => {
    const roleCheck = await rds.getRecordFromRDS(conDB, `SELECT id, name FROM Roles WHERE id = ?`, [roleId]);
    if (!roleCheck?.length) {
        return { statusCode: 404, error: 'Not Found', message: `Role with ID ${roleId} not found`, roleCheck: null };
    }
    return { statusCode: null, roleCheck };
};
const insertAdminUser = async (conDB, { cognitoUsername, email, firstName, phoneNumber, roleId }) => {
    const result = await rds.getRecordFromRDS(
        conDB,
        `INSERT INTO Admin_Users (cognito_username, email, first_name, phone_number, role_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'PENDING', NOW(), NOW())`,
        [cognitoUsername, email, firstName, phoneNumber || null, roleId]
    );
    return result.insertId;
};

// ---------------------------------------------------------------------------
// Send audit to SQS
// ---------------------------------------------------------------------------
const sendAuditEventToSQS = async (data) => {
    if (!data.EventType || !data.Module) return;

    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
        MessageBody: JSON.stringify({
            UserId:     data.userid,
            DateCreated: new Date().toISOString(),
            Name:       data.name,
            CreatedBy:  data.createdBy,
            EventType:  data.EventType,
            Module:     data.Module,
            SubModule:  data.SubModule,
            Reason:     data.Reason || "Created Admin User"
        }),
        QueueUrl:               process.env.queueUrl,
        MessageGroupId:         `${data.Module}_${data.SubModule}`,
        MessageDeduplicationId: messageId
    };

    try {
        await sqs.send(new SendMessageCommand(params));
        console.log("[createAdminUserV2] Audit log sent to SQS");
    } catch (sqsError) {
        console.error("[createAdminUserV2] SQS send error:", sqsError);
    }
};

// ---------------------------------------------------------------------------
// Parse and validate request — returns value or null (and fires callback)
// ---------------------------------------------------------------------------
const parseAndValidate = (event, callback) => {
    const rawBody = event.body || '{}';
    const requestBody = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    const { error, value } = schema.validate({ ...requestBody, ...event.headers });
    if (error) {
        rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.ERRORS,
            rds.apiResponseCodes.UNPROCESSABLE_422,
            "Invalid payload or header provided.",
            error.details
        );
        return null;
    }
    return value;
};

// ---------------------------------------------------------------------------
// Guard: if no cognitoUsernameFromPayload, check Cognito for duplicate email
// Returns conflict response body string or null
// ---------------------------------------------------------------------------
const checkCognitoConflict = async (cognitoUsernameFromPayload, email) => {
    const checkValue = cognitoUsernameFromPayload || email;
    const exists = await checkCognitoUserExists(checkValue);
    return exists ? JSON.stringify({ error: 'Conflict', message: `User '${checkValue}' already exists in Cognito` }) : null;
};

// ---------------------------------------------------------------------------
// Resolve cognitoUsername: reuse from payload or create new in Cognito
// ---------------------------------------------------------------------------
const resolveOrCreateCognitoUser = async (cognitoUsernameFromPayload, { email, firstName, tenantId, newUserId, phoneNumber }) => {
    if (cognitoUsernameFromPayload) {
        const { cognitoUsername } = await createCognitoUser({ email, firstName, cognitoUsername: cognitoUsernameFromPayload, tenantId, newUserId, phoneNumber });
        console.log("[createAdminUserV2] Cognito user created with custom username:", cognitoUsername);
        return cognitoUsername;
    }
    const { cognitoUsername } = await createCognitoUser({ email, firstName, tenantId, newUserId, phoneNumber });
    console.log("[createAdminUserV2] Cognito user created:", cognitoUsername);
    return cognitoUsername;
};

// ---------------------------------------------------------------------------
// Insert user into DB; on failure rollback Cognito and return null
// ---------------------------------------------------------------------------
const insertWithRollback = async (conDB, insertParams, cognitoUsername, cognitoUsernameFromPayload, response, callback) => {
    try {
        return await insertAdminUser(conDB, insertParams);
    } catch (dbError) {
        console.error("[createAdminUserV2] DB insert failed, rolling back Cognito user:", dbError.message);
        if (!cognitoUsernameFromPayload) await rollbackCognitoUser(cognitoUsername);
        await rds.endConnection(conDB);
        response.statusCode = 500;
        response.body = JSON.stringify({ error: 'Internal Server Error', message: 'Failed to save user. Cognito user rolled back.' });
        callback(null, response);
        return null;
    }
};

// ---------------------------------------------------------------------------
// Centralised error handler for catch block
// ---------------------------------------------------------------------------
const handleHandlerError = async (error, cognitoUsername, cognitoUsernameFromPayload, conDB, response, callback) => {
    console.error("[createAdminUserV2] Unhandled error:", error);
    if (cognitoUsername && !cognitoUsernameFromPayload) await rollbackCognitoUser(cognitoUsername);
    if (conDB) try { await rds.endConnection(conDB); } catch (_) {} // eslint-disable-line no-empty
    const isConflict = error.name === 'UsernameExistsException';
    response.statusCode = isConflict ? 409 : 500;
    response.body = JSON.stringify(
        isConflict
            ? { error: 'Conflict', message: 'User already exists in Cognito' }
            : { error: 'Internal Server Error', message: error.message }
    );
    callback(null, response);
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
exports.handler = async (event, _context, callback) => {
    console.log("[createAdminUserV2] Event:", event);
    const response = rds.response;
    let conDB;
    let cognitoUsername;
    let cognitoUsernameFromPayload;
    let tenantId;

    try {
        const value = parseAndValidate(event, callback);
        if (!value) return;

        const { userid, email, cognito_username: _cognitoFromPayload, firstName, phoneNumber, roleId, EventType, Module, SubModule, Reason, CreatedBy, configName } = value;
        cognitoUsernameFromPayload = _cognitoFromPayload || null;

        if (!USER_POOL_ID) throw new Error("cognitoUserPoolId env var is not set");

        const cognitoConflict = await checkCognitoConflict(cognitoUsernameFromPayload, email);
        if (cognitoConflict) {
            response.statusCode = 409;
            response.body = cognitoConflict;
            callback(null, response);
            return;
        }

        conDB = await rds.createConnectionwithDB(userid, true);
        const { statusCode, error: preflightError, message: preflightMsg, roleCheck } = await runPreflightChecks(conDB, { email, roleId });
        if (statusCode) {
            await rds.endConnection(conDB);
            response.statusCode = statusCode;
            response.body = JSON.stringify({ error: preflightError, message: preflightMsg });
            callback(null, response);
            return;
        }

        tenantId = await getAdminTenantId(userid);
        cognitoUsername = await resolveOrCreateCognitoUser(cognitoUsernameFromPayload, { email, firstName, tenantId, newUserId: userid, phoneNumber });

        const insertedId = await insertWithRollback(conDB, { cognitoUsername, email, firstName, phoneNumber, roleId }, cognitoUsername, cognitoUsernameFromPayload, response, callback);
        if (insertedId === null) return;

        await rds.endConnection(conDB);
        conDB = null;

        await sendAuditEventToSQS({
            userid,
            name: configName ,
            createdBy: CreatedBy || userid,
            EventType: EventType || 'CREATE',
            Module:    Module    || 'USER_MANAGEMENT',
            SubModule: SubModule || 'ADMIN_USERS',
            Reason:    Reason    || `Created admin user: ${email}`,
        });

        response.statusCode = 201;
        response.body = JSON.stringify({
            id:              insertedId,
            cognitoUsername,
            email,
            firstName,
            phoneNumber,
            roleId,
            roleName:        roleCheck[0].name,
            status:          'PENDING',
            cognitoAttributes: {
                email,
                name:              firstName || '',
                phone_number:      phoneNumber || '',
                'custom:roles':    'admin,iq',
                'custom:TenantId': tenantId,
                'custom:UserId':   userid
            },
            message:         'Admin user created successfully. Status is PENDING until activated. Temporary password sent via email.'
        });
        callback(null, response);

    } catch (error) {
        await handleHandlerError(error, cognitoUsername, cognitoUsernameFromPayload, conDB, response, callback);
    }
};
