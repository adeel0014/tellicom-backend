const {
    CognitoIdentityProviderClient,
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
                CreatedBy:   data.deletedBy,
                EventType:   data.EventType,
                Module:      data.Module,
                SubModule:   data.SubModule,
                Reason:      data.Reason
            }),
            QueueUrl:               process.env.queueUrl,
            MessageGroupId:         `${data.Module}_${data.SubModule}`,
            MessageDeduplicationId: messageId
        }));
        console.log("[deleteAdminUser] Audit log sent to SQS");
    } catch (sqsError) {
        console.error("[deleteAdminUser] SQS send error:", sqsError);
    }
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
exports.handler = async (event, _context, callback) => {
    console.log("[deleteAdminUser] Event:", event);
    const response = rds.response;
    let conDB;

    try {
        const UserId = event.headers.userid || event.headers.Userid;
        const adminUserId = event.pathParameters?.id;

        if (!UserId) {
            response.statusCode = 400;
            response.body = JSON.stringify({ error: 'Validation Error', message: 'userid header is required' });
            callback(null, response);
            return;
        }

        if (!adminUserId || isNaN(adminUserId)) {
            response.statusCode = 400;
            response.body = JSON.stringify({ error: 'Validation Error', message: 'Valid user ID is required in path' });
            callback(null, response);
            return;
        }

        // Parse optional audit fields from body
        const rawBody = event.body || '{}';
        const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
        const { DeletedBy, EventType, Module, SubModule, Reason, ConfigName } = body;

        // Fetch user from DB
        conDB = await rds.createConnectionwithDB(UserId, true);
        const userRows = await rds.getRecordFromRDS(
            conDB,
            `SELECT id, cognito_username, email, status FROM Admin_Users WHERE id = ?`,
            [adminUserId]
        );

        if (!userRows?.length) {
            await rds.endConnection(conDB);
            response.statusCode = 404;
            response.body = JSON.stringify({ error: 'Not Found', message: `Admin user with ID ${adminUserId} not found` });
            callback(null, response);
            return;
        }

        const user = userRows[0];

        // Already deactivated — idempotent
        if (user.status === 'DEACTIVATED') {
            await rds.endConnection(conDB);
            response.statusCode = 200;
            response.body = JSON.stringify({
                message: 'User is already deactivated',
                id: parseInt(adminUserId),
                status: 'DEACTIVATED'
            });
            callback(null, response);
            return;
        }

        // Soft delete — set status DEACTIVATED in DB
        await rds.getRecordFromRDS(
            conDB,
            `UPDATE Admin_Users SET status = 'DEACTIVATED', updated_at = NOW() WHERE id = ?`,
            [adminUserId]
        );

        // Disable in Cognito — rollback DB if Cognito fails
        try {
            await cognitoClient.send(new AdminDisableUserCommand({
                UserPoolId: USER_POOL_ID,
                Username:   user.cognito_username
            }));
            console.log("[deleteAdminUser] Cognito user disabled:", user.cognito_username);
        } catch (cognitoError) {
            console.error("[deleteAdminUser] Cognito disable failed, rolling back DB:", cognitoError);
            await rds.getRecordFromRDS(
                conDB,
                `UPDATE Admin_Users SET status = 'ACTIVE', updated_at = NOW() WHERE id = ?`,
                [adminUserId]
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
            deletedBy: DeletedBy || UserId,
            EventType: EventType || 'DELETE',
            Module:    Module    || 'USER_MANAGEMENT',
            SubModule: SubModule || 'ADMIN_USERS',
            Reason:    Reason    || `Admin user soft deleted: ${user.email}`
        });

        response.statusCode = 200;
        response.body = JSON.stringify({
            message: 'Admin user deactivated successfully. Cognito access disabled.',
            id:      parseInt(adminUserId),
            email:   user.email,
            status:  'DEACTIVATED'
        });
        callback(null, response);

    } catch (error) {
        console.error("[deleteAdminUser] Error:", error);
        if (conDB) { try { await rds.endConnection(conDB); } catch (_) {} }

        response.statusCode = 500;
        response.body = JSON.stringify({ error: 'Internal Server Error', message: error.message });
        callback(null, response);
    }
};
