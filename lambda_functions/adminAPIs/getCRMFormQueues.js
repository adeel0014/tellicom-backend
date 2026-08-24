const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, _context, callback) => {
    console.log("Event:", event.queryStringParameters);
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            form_id: Joi.number().integer().positive().required()
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Verify the form exists and is not deleted
        const [form] = await rds.getRecordFromRDS(
            conDB,
            `SELECT id FROM CRM_Form WHERE id = ? AND is_deleted = 0`,
            [value.form_id]
        );

        if (!form) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND_404, "CRM form not found.");
        }

        const queues = await rds.getRecordFromRDS(
            conDB,
            `SELECT queue_id FROM Crm_Form_Queues WHERE crm_form_id = ? ORDER BY created_at ASC`,
            [value.form_id]
        );

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "CRM form queues retrieved successfully.",
            {
                form_id: value.form_id,
                queues: queues.map(q => ({ queue_id: q.queue_id }))
            }
        );
    } catch (error) {
        console.log("Error while getting CRM form queues:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
