const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    console.log("Event:", event.queryStringParameters);
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            form_id: Joi.number().integer().required()
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);

        const [form] = await rds.getRecordFromRDS(conDB, `SELECT id, name, description, is_active, created_by, created_date, updated_by, updated_date, is_deleted FROM CRM_Form WHERE id = ?`, [value.form_id]);
        if (!form) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND_404, "CRM form not found.");
        }
        if (form.is_deleted) {
            await rds.endConnection(conDB);
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form retrieved successfully.", []);
        }

        const sections = await rds.getRecordFromRDS(conDB, `SELECT id, section_key, name, display_order FROM CRM_Form_Section WHERE form_id = ? AND is_deleted = 0 ORDER BY display_order ASC`, [value.form_id]);

        if (sections.length > 0) {
            const sectionIds = sections.map(s => s.id);
            const placeholders = sectionIds.map(() => '?').join(',');
            const fields = await rds.getRecordFromRDS(conDB, `SELECT id, form_field_key, section_id, name, label, description, data_type, is_required, mapped_attribute, display_order, metadata FROM CRM_Form_Field WHERE form_id = ? AND section_id IN (${placeholders}) AND is_deleted = 0 AND is_active = 1 ORDER BY section_id, display_order ASC`, [value.form_id, ...sectionIds]);

            const fieldMap = {};
            const scriptMap = {};
            fields.forEach(f => {
                const parsed = {
                    id: f.id,
                    form_field_key: f.form_field_key,
                    name: f.name,
                    label: f.label,
                    description: f.description,
                    data_type: f.data_type,
                    is_required: !!f.is_required,
                    mapped_attribute: f.mapped_attribute,
                    display_order: f.display_order,
                    metadata: typeof f.metadata === 'string' ? JSON.parse(f.metadata) : (f.metadata || null)
                };
                if (f.data_type === 'script') {
                    if (!scriptMap[f.section_id]) scriptMap[f.section_id] = [];
                    scriptMap[f.section_id].push(parsed);
                } else {
                    if (!fieldMap[f.section_id]) fieldMap[f.section_id] = [];
                    fieldMap[f.section_id].push(parsed);
                }
            });

            form.sections = sections.map(s => ({ 
                ...s, 
                fields: fieldMap[s.id] || [],
                scripts: (scriptMap[s.id] || []).map(sc => ({ ...sc, section_key: s.section_key }))
            }));
        } else {
            form.sections = [];
        }

        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form retrieved successfully.", form);
    } catch (error) {
        console.log("Error while getting CRM Form:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
