const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;
//AI generated code - Lambda function to delete a CRM form with audit logging to SQS
exports.handler = async (event, context, callback) => {
    console.log("Event Body", event.body);
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            formId: Joi.number().integer().required(),
            updatedBy: Joi.string().required(),
            eventType: Joi.string().optional(),
            module: Joi.string().optional(),
            subModule: Joi.string().optional(),
            configName: Joi.string().optional()
        }).unknown(true);

        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());

        const [form] = await rds.getRecordFromRDS(conDB, `SELECT id FROM CRM_Form WHERE id = ? AND is_deleted = 0`, [value.formId]);
        if (!form) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND_404, "CRM form not found.");
        }

        const [crmData] = await rds.getRecordFromRDS(conDB, `SELECT id FROM CRM_Data WHERE form_id = ? LIMIT 1`, [value.formId]);
        if (crmData) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Cannot delete form. CRM data exists for this form.");
        }

        await rds.getRecordFromRDS(conDB, `UPDATE CRM_Form SET is_deleted = 1, updated_by = ?, updated_date = ? WHERE id = ?`, [value.updatedBy, timeNow, value.formId]);
        await rds.getRecordFromRDS(conDB, `UPDATE CRM_Form_Section SET is_deleted = 1, updated_by = ?, updated_date = ? WHERE form_id = ?`, [value.updatedBy, timeNow, value.formId]);
        await rds.getRecordFromRDS(conDB, `UPDATE CRM_Form_Field SET is_deleted = 1, updated_by = ?, updated_date = ? WHERE form_id = ?`, [value.updatedBy, timeNow, value.formId]);

        await rds.endConnection(conDB);

        await sendAuditEventToSQS({
            userid: value.userid,
            timeNow,
            name: value.configName,
            CreatedBy: value.updatedBy,
            eventType: value.eventType,
            module: value.module,
            subModule: value.subModule,
            reason: `CRM Form ${value.formId} deleted`
        }, 'Delete');

        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM form deleted successfully.");
    } catch (error) {
        console.log("Error while deleting CRM Form:", { error, body: event.body });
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
