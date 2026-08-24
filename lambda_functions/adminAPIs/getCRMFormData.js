const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

const schema = Joi.object({
    userid: Joi.string().required(),
    contact_id: Joi.string().max(255).required()
}).unknown(true);

const parseField = (f) => ({
    id: f.id, form_field_key: f.form_field_key, name: f.name, label: f.label,
    data_type: f.data_type, is_required: !!f.is_required, mapped_attribute: f.mapped_attribute,
    display_order: f.display_order, metadata: typeof f.metadata === 'string' ? JSON.parse(f.metadata) : (f.metadata || null)
});

const buildFormWithSections = async (conDB, form, form_id) => {
    const sections = await rds.getRecordFromRDS(conDB, `SELECT id, section_key, name, display_order FROM CRM_Form_Section WHERE form_id = ? AND is_deleted = 0 ORDER BY display_order ASC`, [form_id]);
    if (!sections.length) { form.sections = []; form.scripts = []; return; }

    const sectionIds = sections.map(s => s.id);
    const placeholders = sectionIds.map(() => '?').join(',');
    const fields = await rds.getRecordFromRDS(conDB, `SELECT id, form_field_key, section_id, name, label, data_type, is_required, mapped_attribute, display_order, metadata FROM CRM_Form_Field WHERE form_id = ? AND section_id IN (${placeholders}) AND is_deleted = 0 AND is_active = 1 ORDER BY section_id, display_order ASC`, [form_id, ...sectionIds]);

    const fieldMap = {};
    const scriptMap = {};
    fields.forEach(f => {
        const parsed = parseField(f);
        const map = f.data_type === 'script' ? scriptMap : fieldMap;
        if (!map[f.section_id]) map[f.section_id] = [];
        map[f.section_id].push(parsed);
    });

    form.sections = sections.map(s => ({ ...s, fields: fieldMap[s.id] || [] }));
    form.scripts = sections.flatMap(s => (scriptMap[s.id] || []).map(sc => ({ ...sc, section_key: s.section_key })));
};

exports.handler = async (event, context, callback) => {
    console.log("Event:", event.queryStringParameters);
    try {
        const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);

        if (value.contact_id) {
            const records = await rds.getRecordFromRDS(conDB,
                `SELECT id, contact_id, form_id, unique_identifier, data, created_by, created_date, updated_by, updated_date FROM CRM_Data WHERE contact_id = ?`,
                [value.contact_id]
            );

            if (!records.length) {
                await rds.endConnection(conDB);
                return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM data not found for this contact.", { total: 0, records: [] });
            }

            await Promise.all(records.map(async (record) => {
                record.data = typeof record.data === 'string' ? JSON.parse(record.data) : (record.data || {});
                const [form] = await rds.getRecordFromRDS(conDB, `SELECT id, name, description, is_active, created_by, created_date, updated_by, updated_date FROM CRM_Form WHERE id = ? AND is_deleted = 0`, [record.form_id]);
                if (form) {
                    await buildFormWithSections(conDB, form, record.form_id);
                    record.form = form;
                }
            }));

            await rds.endConnection(conDB);
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM data retrieved successfully.", { total: records.length, records });
        }
    } catch (error) {
        console.log("Error while getting CRM Form Data:", { error, query: event.queryStringParameters });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
