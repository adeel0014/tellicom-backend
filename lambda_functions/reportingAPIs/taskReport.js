const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {
    console.log("Events:", event.body);
    try {
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const schema = Joi.object({
            userid: Joi.string().required(),
            agents: Joi.array().items(Joi.string().required()).min(1),
            queues: Joi.array().items(Joi.string()).required(),
            startDate: Joi.string().required(),
            endDate: Joi.string().required(),
            source: Joi.string().required()
        }).unknown(true);
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }
        let aesDecrypt = CryptoJS.AES.decrypt(value.userid, 'awslambda-aes-encryption-key');
        aesDecrypt = aesDecrypt.toString(CryptoJS.enc.Utf8);
        // Build SQL and fields dynamically based on queues
        let sql = `SELECT ContactId, InitiationTimestamp, ConnectedToAgentTimestamp, QueueDuration, DisconnectTimestamp, DNIS, QueueName, Attributes 
        FROM Reporting_Call_Detail WHERE Channel = 'TASK'`;
        const field = [];
        if (value.queues?.length > 0) {
            sql += ` AND (QueueName IN (?) OR QueueName IS NULL)`;
            field.push(value.queues); 
        }
        sql += ` AND DNIS IN (?) AND date(InitiationTimestamp) BETWEEN date(?) AND date(?) ORDER BY InitiationTimestamp ASC`;
        field.push(value.agents, value.startDate, value.endDate);
        const conDB = await rds.createConnectionwithDB(aesDecrypt, false, value.source);
        const result = await rds.getRecordFromRDS(conDB, sql, field);
        await rds.endConnection(conDB);
        let response = [];
        if (result.length) {
            for (const item of result) {
                let att = item.Attributes;
                response.push({
                    StartTime: item.InitiationTimestamp,
                    AcceptTime: item.ConnectedToAgentTimestamp,
                    QueueTime: item.QueueDuration,
                    EndTime: item.DisconnectTimestamp,
                    AgentName: item.DNIS,
                    QueueName: item.QueueName,
                    Description: att.description ? att.description : null,
                    Attachment: att.references ? att.references : null,
                    ContactId: item.ContactId
                })

            }
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Task Management report fetched successfully!", response);
        }
        else {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND, "No Data found against provided filters!", response);
        }
    }
    catch (error) {
        console.log("Error while fetching task management report:", { error, event })
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
