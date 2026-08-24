const { ConnectClient, GetTaskTemplateCommand } = require("@aws-sdk/client-connect");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let client;

exports.handler = async (event, context, callback) => {
    console.log("Event Params:", { headers: event.headers, pathParams: event.pathParameters });
    try {
        // Validate event params 
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
            instanceid: Joi.string().required(),
            taskTemplateId: Joi.string().required()
        }).unknown(true);
        const eventPayload = {
            ...event.headers,
            taskTemplateId: event.pathParameters.taskTemplateId
        };
        const { error, value } = schema.validate({ ...eventPayload });
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid headers or payload provided.",
                error.details
            );
        }
        const instanceId = rds.decrypt(value.instanceid);
        client = await rds.createAwsClient(ConnectClient, value.userid);
        const templateDetails = await getTaskTemplate(instanceId, value.taskTemplateId);
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Task template details fetched successfully!",
            templateDetails
        );
    } catch (error) {
        console.log("Error in getTaskTemplate:", { error, event });
        const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
            message: "Internal Server Error.",
            statusCode: rds.apiResponseCodes.SERVER_ERROR_500
        };
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.ERRORS,
            statusCode,
            message,
            error
        );
    }
};

// Get task template details from AWS Connect
const getTaskTemplate = async (instanceId, taskTemplateId) => {
    try {
        const params = {
            InstanceId: instanceId, // required
            TaskTemplateId: taskTemplateId // required
        };
        const command = new GetTaskTemplateCommand(params);
        return await client.send(command);
    } catch (error) {
        console.error("Error getting task template details:", { error, instanceId, taskTemplateId });
        throw error;
    }
};