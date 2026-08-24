const rds = require("rds");

exports.handler = async (event, _context, callback) => {
    console.log("[getAdminUserById] Event:", event);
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

        conDB = await rds.createConnectionwithDB(UserId, true);

        const rows = await rds.getRecordFromRDS(
            conDB,
            `SELECT
                au.id,
                au.cognito_username  AS cognitoUsername,
                au.email,
                au.first_name        AS firstName,
                au.phone_number      AS phoneNumber,
                au.role_id           AS roleId,
                r.name               AS roleName,
                r.description        AS roleDescription,
                au.status,
                au.created_at        AS createdAt,
                au.updated_at        AS updatedAt
             FROM Admin_Users au
             LEFT JOIN Roles r ON r.id = au.role_id
             WHERE au.id = ?`,
            [adminUserId]
        );

        await rds.endConnection(conDB);

        if (!rows?.length) {
            response.statusCode = 404;
            response.body = JSON.stringify({ error: 'Not Found', message: `Admin user with ID ${adminUserId} not found` });
            callback(null, response);
            return;
        }

        response.statusCode = 200;
        response.body = JSON.stringify(rows[0]);
        callback(null, response);

    } catch (error) {
        console.error("[getAdminUserById] Error:", error);
        if (conDB) { try { await rds.endConnection(conDB); } catch (_) {} }
        response.statusCode = 500;
        response.body = JSON.stringify({ error: 'Internal Server Error', message: error.message });
        callback(null, response);
    }
};
