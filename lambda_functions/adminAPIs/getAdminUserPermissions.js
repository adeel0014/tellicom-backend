const rds = require("rds");

exports.handler = async (event, _context, callback) => {
    console.log("[getAdminUserPermissions] Event:", event);
    const response = rds.response;
    let conDB;

    try {
        const UserId = event.headers.userid || event.headers.Userid;
        const cognitoUsername = event.queryStringParameters?.cognito_username;

        if (!UserId) {
            response.statusCode = 400;
            response.body = JSON.stringify({ error: 'Validation Error', message: 'userid header is required' });
            callback(null, response);
            return;
        }

        if (!cognitoUsername) {
            response.statusCode = 400;
            response.body = JSON.stringify({ error: 'Validation Error', message: 'Valid cognito username is required in path' });
            callback(null, response);
            return;
        }

        conDB = await rds.createConnectionwithDB(UserId, true);

        // Get user + role info
        const userRows = await rds.getRecordFromRDS(
            conDB,
            `SELECT au.id, au.email, au.role_id, r.name AS roleName
             FROM Admin_Users au
             LEFT JOIN Roles r ON r.id = au.role_id
             WHERE au.cognito_username = ?`,
            [cognitoUsername]
        );

        if (!userRows?.length) {
            await rds.endConnection(conDB);
            response.statusCode = 404;
            response.body = JSON.stringify({ error: 'Not Found', message: `Admin user with cognito username ${cognitoUsername} not found` });
            callback(null, response);
            return;
        }

        const user = userRows[0];

        // Resolve effective permissions via role
        const permissions = await rds.getRecordFromRDS(
            conDB,
            `SELECT
                oap.id             AS permissionId,
                oap.module_key     AS moduleKey,
                oap.module_name    AS moduleName,
                oap.description,
                rp.permission_type AS permissionType
             FROM Role_Permissions rp
             INNER JOIN OmniAdminPermissions oap ON oap.id = rp.permission_id
             WHERE rp.role_id = ?
             ORDER BY oap.module_name ASC`,
            [user.role_id]
        );

        await rds.endConnection(conDB);

        response.statusCode = 200;
        response.body = JSON.stringify({
            userId:      user.id,
            email:       user.email,
            roleId:      user.role_id,
            roleName:    user.roleName,
            permissions: permissions.map(p => ({
                permissionId:   p.permissionId,
                moduleKey:      p.moduleKey,
                moduleName:     p.moduleName,
                description:    p.description,
                permissionType: p.permissionType
            }))
        });
        callback(null, response);

    } catch (error) {
        console.error("[getAdminUserPermissions] Error:", error);
        if (conDB) { try { await rds.endConnection(conDB); } catch (_) {} }
        response.statusCode = 500;
        response.body = JSON.stringify({ error: 'Internal Server Error', message: error.message });
        callback(null, response);
    }
};
