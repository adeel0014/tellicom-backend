const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    console.log("Event Body", event.body);
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            form_id: Joi.number().integer().required(),
            is_active: Joi.boolean().required(),
            updated_by: Joi.string().max(60).required(),
            configName: Joi.string().optional(),
            eventType: Joi.string().optional(),
            module: Joi.string().optional(),
            subModule: Joi.string().optional(),
            reason: Joi.string().optional()
        }).unknown(true);

        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());

        const [form] = await rds.getRecordFromRDS(conDB, `SELECT id FROM CRM_Form WHERE id = ? AND is_deleted = 0`, [value.form_id]);
        if (!form) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND_404, "CRM form not found.");
        }

        await rds.getRecordFromRDS(conDB, `UPDATE CRM_Form SET is_active = ?, updated_by = ?, updated_date = ? WHERE id = ?`, [value.is_active ? 1 : 0, value.updated_by, timeNow, value.form_id]);

        await rds.endConnection(conDB);

        await sendAuditEventToSQS({
            userid: value.userid,
            timeNow,
            name: value.configName,
            CreatedBy: value.updated_by,
            eventType: value.eventType,
            module: value.module,
            subModule: value.subModule,
            reason: value.reason
        }, 'Update');

        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, `CRM form ${value.is_active ? 'activated' : 'deactivated'} successfully.`, { form_id: value.form_id, is_active: value.is_active });
    } catch (error) {
        console.log("Error while updating CRM Form status:", { error, body: event.body });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
//AI generated code - SQS integration for audit logging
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
