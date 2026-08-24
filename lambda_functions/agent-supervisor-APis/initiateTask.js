const { ConnectClient, StartTaskContactCommand } = require("@aws-sdk/client-connect");
const Joi = require('rds/node_modules/joi');
const rds = require('rds');

exports.handler = async (event, context, callback) => {
    console.log("Event body: ", event.body);
    const response = rds.response;
    try {
        const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;

        const schema = Joi.object({
            userid: Joi.string().required(),
            instanceid: Joi.string().required(),
            name: Joi.string().required(),
            description: Joi.string().allow('').required(),
            taskExpiry: Joi.string().required(),
            attributes: Joi.object().empty({}).default({}), // allow empty object, default to {}
            references: Joi.object().empty({}).default({}), // allow empty object, default to {}
            scheduledTime: Joi.string().optional(),
            quickConnectId: Joi.string().optional(),
            taskTemplateId: Joi.string().optional()
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.headers, ...body });
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid headers or payload provided.",
                error.details
            );
        }

        // Use the extracted function
        const taskResponse = await createTaskContact(value);
        response.statusCode = 200;
        response.body = JSON.stringify({
            message: "Task created successfully",
            body: taskResponse
        });
        callback(null, response);
    } catch (error) {
        console.log("Error while initiating task:", { error, event });
        const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
            message: "Internal Server Error.",
            statusCode: rds.apiResponseCodes.SERVER_ERROR_500
        };
        response.statusCode = statusCode;
        response.body = JSON.stringify({
            message: message,
            error: error
        });
        callback(null, response);
    }
};

// Creating the task contact
const createTaskContact = async (value) => {
    try {
        const instanceId = rds.decrypt(value.instanceid);
        const connectClient = await rds.createAwsClient(ConnectClient, value.userid);

        const params = {
            InstanceId: instanceId,
            Name: value.name,
            Attributes: value.attributes || {},
            Description: value.description || "",
            References: value.references || {},
            SegmentAttributes: {
                "connect:ContactExpiry": {
                    ValueMap: {
                        ExpiryDuration: {
                            ValueInteger: Number(value.taskExpiry)
                        }
                    }
                }
            }
        };
        if (value.quickConnectId) params.QuickConnectId = value.quickConnectId;
        if (value.taskTemplateId) params.TaskTemplateId = value.taskTemplateId;
        if (value.scheduledTime) params.ScheduledTime = new Date(value.scheduledTime);

        const command = new StartTaskContactCommand(params);
        return await connectClient.send(command);
    } catch (error) {
        console.log("Error creating task contact:", { error, value });
        throw error;
    }
};