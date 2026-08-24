const { ConnectClient, ListTaskTemplatesCommand } = require("@aws-sdk/client-connect");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let client;

exports.handler = async (event, context, callback) => {
    console.log("Event headers:", event.headers);
    try {
        // Validate headers
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
            instanceid: Joi.string().required()
        }).unknown(true);
        const { error, value } = schema.validate(event.headers);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid headers provided.",
                error.details
            );
        }
        const instanceId = rds.decrypt(value.instanceid);
        client = await rds.createAwsClient(ConnectClient, value.userid);
        const taskTemplates = await getTaskTemplatesList(instanceId);
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Task templates list fetched successfully!",
            taskTemplates
        );
    } catch (error) {
        console.log("Error while getting task templates list:", { error, event });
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

// Fetch task templates list from amazon connect
const getTaskTemplatesList = async (instanceId) => {
    try {
        const params = {
            InstanceId: instanceId, // required
            MaxResults: 50,
            Status: "ACTIVE"
        };
        const command = new ListTaskTemplatesCommand(params);
        const result = await client.send(command);
        return result.TaskTemplates;
    } catch (error) {
        console.error("Error getting task templates:", { error, instanceId });
        throw error;
    }
};