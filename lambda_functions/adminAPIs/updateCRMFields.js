const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const CryptoJS = require("rds/node_modules/crypto-js");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
let conDB;

exports.handler = async (event, context, callback) => {
    try {
        console.log("Events:", event.body);
        let response = rds.response;
        // Joi Schema for validation
        const schema = Joi.object({
            userid: Joi.string().required(),  // Validate userId
            data: Joi.array().items(
                Joi.object({
                    id: Joi.number(),
                    name: Joi.string().required(),
                    displayName: Joi.string().allow(null, ''),
                    dataType: Joi.string().required(),
                    dropdownOptions: Joi.alternatives().try(
                        Joi.array().items(Joi.string().max(15)).min(1).max(10),
                        Joi.string()
                    ).allow(null, '').optional(),
                    defaultValue: Joi.string().allow(null, ''),
                    enableDisableBit: Joi.number().valid(0, 1).default(0),
                    CreatedBy: Joi.string().required(),
                    hasSpecialCharacter: Joi.boolean().default(false),
                    description: Joi.string().allow(null, ''),
                    category: Joi.string().valid("new", "update", "nochange").required(),
                    eventType: Joi.string().optional(),
                    module: Joi.string().optional(),
                    subModule: Joi.string().optional(),
                    reason: Joi.string().optional()
                })
            ).required()
        }).unknown(true);
        
        // Parse the event body only if it's a string
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const headers = event.headers;
        // Joi Validation
        const { error, value } = schema.validate({ ...headers, ...requestBody });
        
    if (error) {
        console.error("Validation Error:", error.details);
        return callback(null, {
            statusCode: 422,
            body: JSON.stringify({
                status: 422,
                message: "Invalid input data",
                errors: error.details
            })
        });
    }


    const aesDecrypt = CryptoJS.AES.decrypt(value.userid, 'awslambda-aes-encryption-key');
    const CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);

    const promises = [];
    let message = "No changes for this record";
    conDB = await rds.createConnectionwithDB(value.userid, true);
    const timezone = await rds.getTimezone(conDB);
    const timeNow = await rds.formatTimezone(timezone, new Date());

        // Validate max 30 fields
        const newFieldCount = value.data.filter(i => i.category === 'new').length;
        if (newFieldCount > 0) {
            const [countResult] = await rds.getRecordFromRDS(conDB, `SELECT COUNT(*) as total FROM CRM_Schema WHERE CustomerId = ?`, [CustomerId]);
            if (countResult.total + newFieldCount > 30) {
                await rds.endConnection(conDB);
                return callback(null, { statusCode: 400, body: JSON.stringify({ status: 400, message: `Maximum 30 CRM fields allowed. Current: ${countResult.total}` }) });
            }
        }

        // Process valid data
        value.data.forEach(item => {
            const { id, name, displayName, dataType, description, defaultValue, enableDisableBit, CreatedBy, category, eventType, module, subModule, reason } = item;
            const dropdownOptions = Array.isArray(item.dropdownOptions) ? JSON.stringify(item.dropdownOptions) : (item.dropdownOptions || null);

            let values;
            if (category === 'new') {
                values = {name, displayName, dataType, dropdownOptions, description, defaultValue, enableDisableBit, CreatedBy, CustomerId, timeNow, eventType, module, subModule, reason, userid: value.userid}; 
                promises.push(saveData(values));
                message = "Created/Updated successfully";
            } else if (category === 'update') {
                values = {name, displayName, dataType, dropdownOptions, description, defaultValue, enableDisableBit, CreatedBy, timeNow, id, eventType, module, subModule, reason, userid: value.userid};
                promises.push(updateData(values));
                message = "Created/Updated successfully";
            }
        });

        await Promise.all(promises);


        await rds.endConnection(conDB);

        response.statusCode = 200;
        response.body = JSON.stringify({ status: 200, message: message });
        callback(null, response);

    } catch (err) {
        console.error("Error in insert or update CRMFields", err);
          return rds.apiErrorResponse(
              callback,
              rds.apiResponseTypes.EXCEPTION,
              rds.apiResponseCodes.INTERNAL_SERVER_ERROR,
              "Internal server error."
            );
    }
};

const saveData = async (values) => {
    try {
        const crmQuery = `INSERT INTO CRM_Schema (Name, DisplayName, DataType, DropdownOptions, Description, DefaultValue, EnableDisable, CreatedBy, CustomerId, CreateDate) VALUES (?,?,?,?,?,?,?,?,?,?)`;
        const crmValues = [values.name, values.displayName, values.dataType, values.dropdownOptions, values.description, values.defaultValue, values.enableDisableBit, values.CreatedBy, values.CustomerId, values.timeNow];
        
        await rds.getRecordFromRDS(conDB, crmQuery, crmValues);
        
        // Send audit log to SQS
        await sendAuditEventToSQS(values, 'Create');
        
        return true;
    } catch (err) {
        console.log("Error in insertData", err);
        throw err;
    }
};

const updateData = async (values) => {
    try {
        const crmQuery = `UPDATE CRM_Schema SET Name=?, DisplayName=?, DataType=?, DropdownOptions=?, Description=?, DefaultValue=?, EnableDisable=?, CreatedBy=?, CreateDate=? WHERE id=?`;
        const crmValues = [values.name, values.displayName, values.dataType, values.dropdownOptions, values.description, values.defaultValue, values.enableDisableBit, values.CreatedBy, values.timeNow, values.id];
        
        await rds.getRecordFromRDS(conDB, crmQuery, crmValues);
        
        // Send audit log to SQS
        await sendAuditEventToSQS(values, 'Update');
        
    } catch (err) {
        console.log("Error in updateData", err);
        throw err;
    }
};

const sendAuditEventToSQS = async (values, eventType) => {
    if (values.eventType && values.module) {
        const auditMessage = {
            UserId: values.userid,
            DateCreated: values.timeNow,
            Name: values.name,
            CreatedBy: values.CreatedBy,
            EventType: values.eventType,
            Module: values.module,
            SubModule: values.subModule,
            Reason: values.reason
        };
        
        const messageId = `${values.module}_${values.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const params = {
            MessageBody: JSON.stringify(auditMessage),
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
            // Don't fail the main operation if audit logging fails
        }
    }
};