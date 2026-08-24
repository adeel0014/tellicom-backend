const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    console.log("Event:", event.queryStringParameters);
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            is_active: Joi.boolean().optional()
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);

        const conditions = ['is_deleted = 0'];
        const params = [];

        if (value.is_active !== undefined) {
            conditions.push('is_active = ?');
            params.push(value.is_active ? 1 : 0);
        }

        const whereClause = `WHERE ${conditions.join(' AND ')}`;

        const forms = await rds.getRecordFromRDS(conDB, `SELECT id, name, description, is_active, created_by, created_date, updated_by, updated_date FROM CRM_Form ${whereClause} ORDER BY created_date DESC`, params);

        // Check for existing data in CRM_Data table for each form
        if (forms.length > 0) {
            const formIds = forms.map(f => f.id);
            const placeholders = formIds.map(() => '?').join(',');
            const existingData = await rds.getRecordFromRDS(conDB, `SELECT DISTINCT form_id FROM CRM_Data WHERE form_id IN (${placeholders})`, formIds);
            const existingFormIds = new Set(existingData.map(d => d.form_id));
            
            // Add existing flag to each form
            forms.forEach(form => {
                form.existing = existingFormIds.has(form.id);
            });
        }

        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form list retrieved successfully.", { forms });
    } catch (error) {
        console.log("Error while getting CRM Form list:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
