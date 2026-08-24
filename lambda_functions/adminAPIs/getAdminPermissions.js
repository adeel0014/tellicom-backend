const rds = require("rds");

exports.handler = async (event, _context, callback) => {
    console.log("Event:", event);
    const UserId = event.headers.userid || event.headers.Userid;
    const response = rds.response;
    let conDB;

    try {
        if (!UserId) {
            response.statusCode = 400;
            response.body = JSON.stringify({
                error: 'Validation Error',
                message: 'userid header is required'
            });
            callback(null, response);
            return;
        }

        conDB = await rds.createConnectionwithDB(UserId, true);

        const query = `
            SELECT
                id,
                module_key  AS moduleKey,
                module_name AS moduleName,
                description
            FROM OmniAdminPermissions
            ORDER BY module_name ASC
        `;

        const permissions = await rds.getRecordFromRDS(conDB, query, []);
        await rds.endConnection(conDB);
        conDB = null;

        console.log({ permissionsCount: permissions.length });

        response.statusCode = 200;
        response.body = JSON.stringify({
            permissions,
            totalCount: permissions.length
        });
        callback(null, response);

    } catch (error) {
        console.error("Error while fetching admin permissions:", error);

        if (conDB) {
            try {
                await rds.endConnection(conDB);
            } catch (closeError) {
                console.error("Error closing database connection:", closeError);
            }
        }

        response.statusCode = 500;
        response.body = JSON.stringify({
            error: 'Internal Server Error',
            message: error.message
        });
        callback(null, response);
    }
};
