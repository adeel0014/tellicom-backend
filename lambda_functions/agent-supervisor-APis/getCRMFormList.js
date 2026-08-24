const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    console.log("Event:", event.queryStringParameters);
    try {
        const body = event.body ? JSON.parse(event.body) : {};

        const schema = Joi.object({
            userid: Joi.string().required(),
            queue_ids: Joi.array().items(Joi.string()).min(1).required()
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers, ...body });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);

        const conditions = ['cf.is_deleted = 0', 'cf.is_active = 1'];

        const whereClause = `WHERE ${conditions.join(' AND ')}`;

        const placeholders = value.queue_ids.map(() => '?').join(',');
        const params = [...value.queue_ids];
        const query = `SELECT cf.id, cf.name, cf.description, cf.is_active, cf.created_by, cf.created_date, cf.updated_by, cf.updated_date,
                     GROUP_CONCAT(cfq.queue_id) AS queue_ids
                     FROM CRM_Form cf
                     INNER JOIN Crm_Form_Queues cfq ON cfq.crm_form_id = cf.id AND cfq.queue_id IN (${placeholders})
                     ${whereClause}
                     GROUP BY cf.id
                     ORDER BY cf.created_date DESC`;

        const forms = await rds.getRecordFromRDS(conDB, query, params);
        forms.forEach(form => {
            form.queue_ids = form.queue_ids ? form.queue_ids.split(',') : [];
        });

        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form list retrieved successfully.", { total: forms.length, forms });
    } catch (error) {
        console.log("Error while getting CRM Form list:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
 