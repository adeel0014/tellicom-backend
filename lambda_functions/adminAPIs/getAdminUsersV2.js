const rds = require('rds');
const Joi = require("rds/node_modules/joi");
let conDB;

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

exports.handler = async (event, _context, callback) => {
    try {
        const schema = Joi.object({
            userid:   Joi.string().required(),
            page:     Joi.number().integer().min(1).default(1),
            pageSize: Joi.number().integer().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
            roleId:   Joi.number().integer().positive().optional()
        }).unknown(true);

        const queryParams = event.queryStringParameters || {};
        const { error, value } = schema.validate({ ...queryParams, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or header provided.",
                error.details
            );
        }

        const { page, pageSize, roleId } = value;
        const offset = (page - 1) * pageSize;

        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Build dynamic WHERE clause for users
        const conditions = [];
        const params = [];

        if (roleId) {
            conditions.push('au.role_id = ?');
            params.push(roleId);
        }
        conditions.push('au.status != ?');
        params.push('DEACTIVATED');

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

        // Run users count, paginated users, and roles list in parallel
        const [countResult, users, roles] = await Promise.all([
            rds.getRecordFromRDS(
                conDB,
                `SELECT COUNT(au.id) AS total FROM Admin_Users au ${whereClause}`,
                [...params]
            ),
            rds.getRecordFromRDS(
                conDB,
                `SELECT
                    au.id,
                    au.cognito_username  AS cognitoUsername,
                    au.email,
                    au.first_name        AS firstName,
                    au.phone_number      AS phoneNumber,
                    au.role_id           AS roleId,
                    r.name               AS roleName,
                    au.status,
                    au.created_at        AS createdAt,
                    au.updated_at        AS updatedAt
                FROM Admin_Users au
                LEFT JOIN Roles r ON r.id = au.role_id
                ${whereClause}
                ORDER BY au.created_at DESC
                LIMIT ? OFFSET ?`,
                [...params, pageSize, offset]
            ),
            rds.getRecordFromRDS(
                conDB,
                `SELECT
                    r.id,
                    r.name,
                    r.description,
                    r.is_system         AS isSystem,
                    COUNT(DISTINCT au.id) AS userCount
                FROM Roles r
                LEFT JOIN Admin_Users au ON au.role_id = r.id AND au.status = 'ACTIVE'
                GROUP BY r.id, r.name, r.description, r.is_system
                ORDER BY r.name ASC`,
                []
            )
        ]);

        await rds.endConnection(conDB);

        const total = parseInt(countResult?.[0]?.total) || 0;
        const totalPages = Math.ceil(total / pageSize);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Admin users fetched successfully.",
            {
                users,
                roles: roles.map(r => ({
                    id: r.id,
                    name: r.name,
                    description: r.description,
                    isSystem: r.isSystem === 1,
                    userCount: parseInt(r.userCount) || 0
                })),
                pagination: {
                    page,
                    pageSize,
                    total,
                    totalPages,
                    hasNextPage: page < totalPages,
                    hasPreviousPage: page > 1
                }
            }
        );
    } catch (error) {
        console.error("Error while getting Admin users:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.ERRORS,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal Server Error."
        );
    }
};
