const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

const schema = Joi.object({
    userid: Joi.string().required(),
    form_id: Joi.number().integer().required(),
    name: Joi.string().max(100).required(),
    description: Joi.string().max(255).allow(null, '').optional(),
    is_active: Joi.boolean().default(true),
    updated_by: Joi.string().max(60).required(),
    eventType: Joi.string().optional(),
    module: Joi.string().optional(),
    subModule: Joi.string().optional(),
    reason: Joi.string().optional(),
    sections: Joi.array().items(
        Joi.object({
            id: Joi.number().integer().optional(),
            section_key: Joi.string().max(100).required(),
            name: Joi.string().max(100).required(),
            display_order: Joi.number().integer().default(0),
            fields: Joi.array().items(
                Joi.object({
                    id: Joi.number().integer().optional(),
                    form_field_key: Joi.string().max(100).required(),
                    name: Joi.string().max(100).required(),
                    label: Joi.string().max(150).optional(),
                    description: Joi.string().max(255).allow(null, '').optional(),
                    data_type: Joi.string().valid('text', 'number', 'date', 'boolean', 'dropdown', 'unique_identifier', 'textarea', 'script').required(),
                    is_required: Joi.boolean().default(false),
                    is_active: Joi.boolean().default(true),
                    mapped_attribute: Joi.string().max(100).allow(null, '').optional(),
                    display_order: Joi.number().integer().default(0),
                    metadata: Joi.object().allow(null).optional()
                })
            ).min(1).required()
        })
    ).min(1).required(),
    scripts: Joi.array().items(
        Joi.object({
            id: Joi.number().integer().optional(),
            form_field_key: Joi.string().max(100).optional(),
            section_key: Joi.string().max(100).optional(),
            name: Joi.string().max(100).optional(),
            label: Joi.string().max(150).optional(),
            description: Joi.string().max(255).allow(null, '').optional(),
            data_type: Joi.string().valid('script').optional(),
            is_required: Joi.boolean().default(false),
            is_active: Joi.boolean().default(true),
            mapped_attribute: Joi.string().max(100).allow(null, '').optional(),
            display_order: Joi.number().integer().default(0),
            metadata: Joi.object().allow(null).optional()
        })
    ).optional()
}).unknown(true);

exports.handler = async (event, context, callback) => {
    console.log("Event Body", event.body);
    try {
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());

        // Verify form exists
        const [form] = await rds.getRecordFromRDS(conDB, `SELECT id FROM CRM_Form WHERE id = ? AND is_deleted = 0`, [value.form_id]);
        if (!form) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND_404, "CRM form not found.");
        }

        await conDB.promise().beginTransaction();
        try {
            await updateFormAndSections(value, timeNow);
            await handleScripts(value, timeNow);
            await conDB.promise().commit();
        } catch (dbError) {
            if (conDB?.connection?.state !== 'disconnected') {
                await conDB.promise().rollback();
            }
            throw dbError;
        }

        await rds.endConnection(conDB);

        await sendAuditEventToSQS({
            userid: value.userid,
            timeNow,
            name: value.name,
            CreatedBy: value.updated_by,
            eventType: value.eventType,
            module: value.module,
            subModule: value.subModule,
            reason: value.reason
        }, 'Update');

        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form updated successfully.", { form_id: value.form_id });
    } catch (error) {
        console.log("Error while updating CRM Form:", { error, body: event.body });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};

const updateFormAndSections = async (value, timeNow) => {
    await updateForm(value, timeNow);

    for (const section of value.sections) {
        let section_id = section.id;
        if (section.id) {
            await updateSection(section, value, timeNow);
        } else {
            section_id = await insertSection(section, value.form_id, value, timeNow);
        }
        for (const field of section.fields) {
            if (field.id) {
                await updateField(field, value, timeNow);
            } else {
                await insertField(field, section_id, value.form_id, value, timeNow);
            }
        }
    }
};

const handleScripts = async (value, timeNow) => {
    if (value.scripts && value.scripts.length > 0) {
        for (const script of value.scripts) {
            await processScript(script, value, timeNow);
        }
    }
};

const processScript = async (script, value, timeNow) => {
    if (!script.id) {
        const sectionRow = await rds.getRecordFromRDS(conDB, `SELECT id FROM CRM_Form_Section WHERE form_id = ? AND section_key = ?`, [value.form_id, script.section_key]);
        const section_id = sectionRow[0]?.id;
        await insertField(script, section_id, value.form_id, value, timeNow);
    } else if (Object.keys(script).length === 1) {
        await rds.getRecordFromRDS(conDB, `UPDATE CRM_Form_Field SET is_deleted = 1, updated_by = ?, updated_date = ? WHERE id = ?`, [value.updated_by, timeNow, script.id]);
    } else {
        await updateField(script, value, timeNow);
    }
};

const insertField = async (field, section_id, form_id, data, timeNow) => {
    const sql = `INSERT INTO CRM_Form_Field (form_field_key, form_id, section_id, name, label, description, data_type, is_required, mapped_attribute, display_order, metadata, created_by, created_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await rds.getRecordFromRDS(conDB, sql, [
        field.form_field_key, form_id, section_id, field.name || null, field.label || null,
        field.description || null, field.data_type, field.is_required ? 1 : 0,
        field.mapped_attribute || null, field.display_order,
        field.metadata ? JSON.stringify(field.metadata) : null,
        data.updated_by, timeNow
    ]);
};

const updateForm = async (data, timeNow) => {
    const sql = `UPDATE CRM_Form SET name = ?, description = ?, is_active = ?, updated_by = ?, updated_date = ? WHERE id = ?`;
    await rds.getRecordFromRDS(conDB, sql, [data.name, data.description || null, data.is_active ? 1 : 0, data.updated_by, timeNow, data.form_id]);
};

const insertSection = async (section, form_id, data, timeNow) => {
    const sql = `INSERT INTO CRM_Form_Section (section_key, form_id, name, display_order, created_by, created_date) VALUES (?, ?, ?, ?, ?, ?)`;
    const result = await rds.getRecordFromRDS(conDB, sql, [section.section_key, form_id, section.name, section.display_order, data.updated_by, timeNow]);
    return result.insertId;
};

const updateSection = async (section, data, timeNow) => {
    const sql = `UPDATE CRM_Form_Section SET name = ?, display_order = ?, updated_by = ?, updated_date = ? WHERE id = ?`;
    await rds.getRecordFromRDS(conDB, sql, [section.name, section.display_order, data.updated_by, timeNow, section.id]);
};

const updateField = async (field, data, timeNow) => {
    const sql = `UPDATE CRM_Form_Field SET name = ?, label = ?, description = ?, is_required = ?, is_active = ?, mapped_attribute = ?, display_order = ?, metadata = ?, updated_by = ?, updated_date = ? WHERE id = ?`;
    await rds.getRecordFromRDS(conDB, sql, [
        field.name || null, field.label, field.description || null,
        field.is_required ? 1 : 0, field.is_active ? 1 : 0, field.mapped_attribute || null,
        field.display_order, field.metadata ? JSON.stringify(field.metadata) : null,
        data.updated_by, timeNow, field.id
    ]);
};

const sendAuditEventToSQS = async (values, eventType) => {
    if (values.eventType && values.module) {
        const messageId = `${values.module}_${values.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const params = {
            MessageBody: JSON.stringify({
                UserId: values.userid,
                DateCreated: values.timeNow,
                Name: values.name,
                CreatedBy: values.CreatedBy,
                EventType: values.eventType,
                Module: values.module,
                SubModule: values.subModule,
                Reason: values.reason
            }),
            QueueUrl: process.env.queueUrl,
            MessageGroupId: `${values.module}_${values.subModule}`,
            MessageDeduplicationId: messageId
        };
        try {
            const command = new SendMessageCommand(params);
            await sqs.send(command);
            console.log(`Audit log sent to SQS for ${eventType}`);
        } catch (sqsError) {
            console.error("SQS send error:", sqsError);
        }
    }
};
