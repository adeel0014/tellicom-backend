const {
    CognitoIdentityProviderClient,
    AdminEnableUserCommand,
    AdminDisableUserCommand
} = require("@aws-sdk/client-cognito-identity-provider");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const rds = require("rds");

const sqs = new SQSClient();

// Cognito client — SaaS account, env vars
const cognitoClient = new CognitoIdentityProviderClient({
    region: process.env.cognito_region
});
const USER_POOL_ID = process.env.cognitoUserPoolId;

const VALID_STATUSES = ['ACTIVE', 'INACTIVE'];

const updateCognitoUserStatus = async (cognitoUsername, status) => {
    const CommandClass = status === 'ACTIVE' ? AdminEnableUserCommand : AdminDisableUserCommand;
    await cognitoClient.send(new CommandClass({
        UserPoolId: USER_POOL_ID,
        Username: cognitoUsername
    }));
    console.log(`[updateAdminUserStatus] Cognito user ${status === 'ACTIVE' ? 'enabled' : 'disabled'}:`, cognitoUsername);
};

// ---------------------------------------------------------------------------
// Audit SQS
// ---------------------------------------------------------------------------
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
        console.log("[updateAdminUserStatus] Audit log sent to SQS");
    } catch (sqsError) {
        console.error("[updateAdminUserStatus] SQS send error:", sqsError);
    }
};

// ---------------------------------------------------------------------------
// Validate handler inputs — returns error message or null
// ---------------------------------------------------------------------------
const validateRequest = (UserId, cognitoUsername, status) => {
    if (!UserId)          return 'userid header is required';
    if (!cognitoUsername) return 'cognito_username is required in body';
    if (!status || !VALID_STATUSES.includes(status))
        return `status must be one of: ${VALID_STATUSES.join(', ')}`;
    return null;
};

// ---------------------------------------------------------------------------
// Update DB + Cognito with rollback on Cognito failure
// ---------------------------------------------------------------------------
const updateStatusWithRollback = async (conDB, user, adminUserId, status) => {
    await rds.getRecordFromRDS(
        conDB,
        `UPDATE Admin_Users SET status = ?, updated_at = NOW() WHERE id = ?`,
        [status, adminUserId]
    );
    try {
        await updateCognitoUserStatus(user.cognito_username, status);
    } catch (cognitoError) {
        console.error("[updateAdminUserStatus] Cognito update failed, rolling back DB:", cognitoError);
        await rds.getRecordFromRDS(
            conDB,
            `UPDATE Admin_Users SET status = ?, updated_at = NOW() WHERE id = ?`,
            [user.status, adminUserId]
        );
        throw cognitoError;
    }
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
exports.handler = async (event, _context, callback) => {
    console.log("[updateAdminUserStatus] Event:", event);
    const response = rds.response;
    let conDB;

    try {
        const UserId  = event.headers.userid || event.headers.Userid;
        const rawBody = event.body || '{}';
        const body    = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
        const { cognito_username, status, UpdatedBy, EventType, Module, SubModule, Reason, ConfigName } = body;

        const validationError = validateRequest(UserId, cognito_username, status);
        if (validationError) {
            response.statusCode = 400;
            response.body = JSON.stringify({ error: 'Validation Error', message: validationError });
            callback(null, response);
            return;
        }

        conDB = await rds.createConnectionwithDB(UserId, true);
        const userRows = await rds.getRecordFromRDS(
            conDB,
            `SELECT id, cognito_username, email, status FROM Admin_Users WHERE cognito_username = ?`,
            [cognito_username]
        );

        if (!userRows?.length) {
            await rds.endConnection(conDB);
            response.statusCode = 404;
            response.body = JSON.stringify({ error: 'Not Found', message: `Admin user with cognito_username ${cognito_username} not found` });
            callback(null, response);
            return;
        }

        const user      = userRows[0];
        const isActive  = status === 'ACTIVE';
        const actionStr = isActive ? 'activated' : 'deactivated';

        if (user.status === status) {
            await rds.endConnection(conDB);
            response.statusCode = 200;
            response.body = JSON.stringify({ message: `User is already ${status}`, cognito_username, status });
            callback(null, response);
            return;
        }

        // Update DB status
        await rds.getRecordFromRDS(
            conDB,
            `UPDATE Admin_Users SET status = ?, updated_at = NOW() WHERE cognito_username = ?`,
            [status, cognito_username]
        );

        // Enable/disable Cognito user — rollback DB if Cognito fails
        try {
            await updateCognitoUserStatus(cognito_username, status);
        } catch (cognitoError) {
            console.error("[updateAdminUserStatus] Cognito update failed, rolling back DB:", cognitoError);
            await rds.getRecordFromRDS(
                conDB,
                `UPDATE Admin_Users SET status = ?, updated_at = NOW() WHERE cognito_username = ?`,
                [user.status, cognito_username]
            );
            await rds.endConnection(conDB);
            conDB = null;
            throw cognitoError;
        }

        await rds.endConnection(conDB);
        conDB = null;

        // Audit log
        await sendAuditEventToSQS({
            userid:    UserId,
            name:      ConfigName || user.email,
            updatedBy: UpdatedBy || UserId,
            EventType: EventType || (isActive ? 'ACTIVATE' : 'DEACTIVATE'),
            Module:    Module    || 'USER_MANAGEMENT',
            SubModule: SubModule || 'ADMIN_USERS',
            Reason:    Reason    || `Admin user ${actionStr}: ${user.email}`
        });

        response.statusCode = 200;
        response.body = JSON.stringify({
            message: `Admin user ${actionStr} successfully`,
            cognito_username,
            status
        });
        callback(null, response);

    } catch (error) {
        console.error("[updateAdminUserStatus] Error:", error);
        if (conDB) { try { await rds.endConnection(conDB); } catch (_) {} }
        response.statusCode = 500;
        response.body = JSON.stringify({ error: 'Internal Server Error', message: error.message });
        callback(null, response);
    }
};
