const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

const schema = Joi.object({
    userid: Joi.string().required(),
    name: Joi.string().max(100).required(),
    description: Joi.string().max(255).optional(),
    is_active: Joi.boolean().default(true),
    created_by: Joi.string().max(60).required(),
    eventType: Joi.string().optional(),
    module: Joi.string().optional(),
    subModule: Joi.string().optional(),
    reason: Joi.string().optional(),
    sections: Joi.array().items(
        Joi.object({
            section_key: Joi.string().max(100).required(),
            name: Joi.string().max(100).required(),
            display_order: Joi.number().integer().default(0),
            fields: Joi.array().items(
                Joi.object({
                    form_field_key: Joi.string().max(100).required(),
                    name: Joi.string().max(100).required(),
                    label: Joi.string().max(150).optional(),
                    description: Joi.string().max(255).optional(),
                    data_type: Joi.string().valid('text', 'number', 'date', 'boolean', 'dropdown', 'unique_identifier', 'textarea', 'script').required(),
                    is_required: Joi.boolean().default(false),
                    mapped_attribute: Joi.string().max(100).optional(),
                    display_order: Joi.number().integer().default(0),
                    metadata: Joi.object().allow(null).optional()
                })
            ).min(1).required()
        })
    ).min(1).required(),
    scripts: Joi.array().items(
        Joi.object({
            form_field_key: Joi.string().max(100).required(),
            section_key: Joi.string().max(100).required(),
            name: Joi.string().max(100).optional(),
            label: Joi.string().max(150).optional(),
            description: Joi.string().max(255).optional(),
            data_type: Joi.string().valid('script').required(),
            is_required: Joi.boolean().default(false),
            mapped_attribute: Joi.string().max(100).optional(),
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

        await conDB.promise().beginTransaction();
        let form_id;
        try {
            form_id = await insertForm(value, timeNow);
            const sections = await insertSections(value.sections, form_id, value, timeNow);
            await insertAllFields(value.sections, value.scripts || [], sections, form_id, value, timeNow);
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
            CreatedBy: value.created_by,
            eventType: value.eventType,
            module: value.module,
            subModule: value.subModule,
            reason: value.reason
        }, 'Create');

        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form created successfully.", { form_id });
    } catch (error) {
        console.log("Error while creating CRM Form:", { error, body: event.body });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};

const insertForm = async (data, timeNow) => {
    const sql = `INSERT INTO CRM_Form (name, description, is_active, created_by, created_date) VALUES (?, ?, ?, ?, ?)`;
    const result = await rds.getRecordFromRDS(conDB, sql, [data.name, data.description || null, data.is_active ? 1 : 0, data.created_by, timeNow]);
    return result.insertId;
};

const insertSections = async (sections, form_id, data, timeNow) => {
    const sql = `INSERT INTO CRM_Form_Section (section_key, form_id, name, display_order, created_by, created_date) VALUES ${sections.map(() => '(?, ?, ?, ?, ?, ?)').join(',')}`;
    const values = sections.flatMap(s => [s.section_key, form_id, s.name, s.display_order, data.created_by, timeNow]);
     await rds.getRecordFromRDS(conDB, sql, values);
    // fetch inserted sections by section_key to get their IDs
    const keys = sections.map(s => s.section_key);
    const placeholders = keys.map(() => '?').join(',');
    return await rds.getRecordFromRDS(conDB, `SELECT id, section_key FROM CRM_Form_Section WHERE form_id = ? AND section_key IN (${placeholders})`, [form_id, ...keys]);
};

const insertAllFields = async (sections, scripts, insertedSections, form_id, data, timeNow) => {
    const sectionMap = insertedSections.reduce((acc, s) => { acc[s.section_key] = s.id; return acc; }, {});
    const sectionFields = sections.flatMap(s => s.fields.map(f => ({ ...f, section_id: sectionMap[s.section_key] })));
    const scriptFields = scripts.map(s => ({ ...s, section_id: sectionMap[s.section_key] }));
    const allFields = [...sectionFields, ...scriptFields];
    if (!allFields.length) return;
    const sql = `INSERT INTO CRM_Form_Field (form_field_key, form_id, section_id, name, label, description, data_type, is_required, mapped_attribute, display_order, metadata, created_by, created_date) VALUES ${allFields.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(',')}`;
    const values = allFields.flatMap(f => [
        f.form_field_key, form_id, f.section_id, f.name || null, f.label, f.description || null, f.data_type,
        f.is_required ? 1 : 0, f.mapped_attribute || null,
        f.display_order, f.metadata ? JSON.stringify(f.metadata) : null,
        data.created_by, timeNow
    ]);
    await rds.getRecordFromRDS(conDB, sql, values);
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
