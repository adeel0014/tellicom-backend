const rds = require("rds");
const Joi = require("rds/node_modules/joi");

// Constants for pagination
const PAGINATION_DEFAULTS = {
    DEFAULT_PAGE: 1,
    DEFAULT_LIMIT: 50,
    MIN_LIMIT: 1
};

exports.handler = async (event, context, callback) => {
    try {
        const schema = Joi.object({
            itemType: Joi.string().valid("RELEASE", "FEATURE").required(),
            customerId: Joi.string().default("ALL_CUSTOMERS").optional(),
            agentId: Joi.string().default("ALL_AGENTS").optional(),
            feedbackType: Joi.string().default("ALL_FEEDBACK_TYPES").optional(),
            version: Joi.string().default("ALL_VERSIONS").optional(),
            page: Joi.number().integer().min(PAGINATION_DEFAULTS.MIN_LIMIT).optional(),
            limit: Joi.number().integer()
                .min(PAGINATION_DEFAULTS.MIN_LIMIT)
                .optional()
        }).unknown(true);

        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate(requestBody);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }

        const { feedbackData, totalRecords, totalPages, page, limit } = await fetchUserFeedback(value);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            feedbackData?.length ?
                "User feedback fetched successfully." : "No user feedback found.",
            {
                records: feedbackData,
                pagination: {
                    currentPage: page,
                    totalPages: totalPages,
                    totalRecords: totalRecords,
                    limit: limit,
                    hasNextPage: page < totalPages,
                    hasPreviousPage: page > 1
                }
            }
        );

    } catch (error) {
        console.error("Error in getUserFeedback lambda:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

/**
 * Fetches user feedback data with pagination
 */
async function fetchUserFeedback(filters) {
    let userAccountsDB;
    try {
        const page = filters.page || PAGINATION_DEFAULTS.DEFAULT_PAGE;
        const limit = filters.limit || PAGINATION_DEFAULTS.DEFAULT_LIMIT;
        const offset = (page - 1) * limit;
        userAccountsDB = await rds.createConnectionwithDB('omningage', false);

        const countFilters = buildFeedbackFilters(filters);
        const countSql = `SELECT COUNT(*) as total 
                      FROM UserAccounts.UserFeedback 
                      WHERE ${countFilters.whereClause}`;

        const totalResult = await rds.getRecordFromRDS(userAccountsDB, countSql, countFilters.values);
        const totalRecords = totalResult[0].total;
        const totalPages = Math.ceil(totalRecords / limit);

        const dataFilters = buildFeedbackFilters(filters, 'uf');
        const sql = `SELECT uf.UserId, uf.ReleaseVersion, uf.FeedbackScore, uf.UserComments, uf.CustomerId, uf.AgentName, 
                        uf.ReleaseId, uf.ReleaseItemId, uf.TargetType, uf.CreatedAt, ri.title as ReleaseItemTitle 
                 FROM UserAccounts.UserFeedback uf
                 LEFT JOIN UserAccounts.release_items ri ON uf.ReleaseItemId = ri.id
                 WHERE ${dataFilters.whereClause}
                 ORDER BY uf.CreatedAt DESC 
                 LIMIT ? OFFSET ?`;
        const fields = [...dataFilters.values, limit, offset];

        const feedbackData = await rds.getRecordFromRDS(userAccountsDB, sql, fields);
        await rds.endConnection(userAccountsDB);
        return { feedbackData, totalRecords, totalPages, page, limit };
    } catch (error) {
        console.log("Error while fetching user feedback:", { error, filters });
        if (userAccountsDB) {
            await rds.endConnection(userAccountsDB);
        }
        throw error;
    }
}

/**
 * Builds WHERE clause and parameter array for feedback queries and records count
 */
function buildFeedbackFilters(filters, tableAlias = '') {
    try {
        const conditions = [];
        const values = [];
        const prefix = tableAlias ? `${tableAlias}.` : '';

        // Filter by itemType (required field)
        if (filters.itemType === "RELEASE") {
            conditions.push(`${prefix}TargetType = ?`);
            values.push('release');
        } else if (filters.itemType === "FEATURE") {
            conditions.push(`(${prefix}TargetType != ? OR ${prefix}TargetType IS NOT NULL)`);
            values.push('release');
        }

        // Optional filters - skip if empty string or default "ALL_*" values
        if (filters.customerId && filters.customerId !== "" && filters.customerId !== "ALL_CUSTOMERS") {
            conditions.push(`${prefix}CustomerId = ?`);
            values.push(filters.customerId);
        }

        if (filters.agentId && filters.agentId !== "" && filters.agentId !== "ALL_AGENTS") {
            conditions.push(`${prefix}UserId = ?`);
            values.push(filters.agentId);
        }

        if (filters.feedbackType && filters.feedbackType !== "" && filters.feedbackType !== "ALL_FEEDBACK_TYPES") {
            conditions.push(`${prefix}FeedbackScore = ?`);
            values.push(filters.feedbackType);
        }

        if (filters.version && filters.version !== "" && filters.version !== "ALL_VERSIONS") {
            conditions.push(`${prefix}ReleaseVersion = ?`);
            values.push(filters.version);
        }

        const whereClause = conditions.length > 0
            ? conditions.join(' AND ')
            : '1=1';

        return { whereClause, values };
    } catch (error) {
        console.log("Error while building feedback filters:", { error, filters, tableAlias });
        throw error;
    }
}