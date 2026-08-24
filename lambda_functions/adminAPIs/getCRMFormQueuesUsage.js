const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, _context, callback) => {
    console.log("Event:", event.queryStringParameters);
    try {
        const schema = Joi.object({
            userid: Joi.string().required()
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Fetch all standard queues with their active (non-deleted) CRM form associations.
        // GROUP_CONCAT aggregates form IDs per queue in a single query — avoids N+1 lookups.
        // CASE WHEN cf.id IS NOT NULL ensures deleted forms are excluded from formIds
        // while still returning queues that have zero or only deleted associations.
        const rows = await rds.getRecordFromRDS(
            conDB,
            `SELECT
                qd.QueueId   AS queue_id,
                qd.QueueName AS queue_name,
                GROUP_CONCAT(
                    CASE WHEN cf.id IS NOT NULL THEN cfq.crm_form_id END
                    ORDER BY cfq.crm_form_id ASC
                ) AS form_ids
             FROM Queue_Detail qd
             LEFT JOIN Crm_Form_Queues cfq ON cfq.queue_id = qd.QueueId
             LEFT JOIN CRM_Form cf ON cf.id = cfq.crm_form_id AND cf.is_deleted = 0
             WHERE qd.QueueType = 'STANDARD'
               AND qd.isDeleted = 0
               AND qd.QueueName IS NOT NULL
               AND qd.QueueId IS NOT NULL
             GROUP BY qd.QueueId, qd.QueueName
             ORDER BY qd.QueueName ASC`,
            []
        );

        await rds.endConnection(conDB);

        const data = rows.map(row => ({
            queue_id: row.queue_id,
            queue_name: row.queue_name,
            formIds: row.form_ids
                ? row.form_ids.split(',').map(Number)
                : []
        }));

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "CRM form queue usage retrieved successfully.",
            data
        );
    } catch (error) {
        console.log("Error while getting CRM form queue usage:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
