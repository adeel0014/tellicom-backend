const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("Event Body:", event.body);
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const schema = Joi.object().keys({
        userid: Joi.string().required(),
        agentId: Joi.string().required(),
        eventType: Joi.string().required(),
        feedback: Joi.number().required(),
    }).unknown(true);

    const { error, value } = schema.validate({ ...body, ...event.headers });
    if (error) {
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    const response = rds.response;

    try {
        if ((!value.agentId || !value.eventType || !value.feedback) || (value.feedback != 1 && value.feedback != 5 && value.feedback != 10)) // 1 for negative, 5 for neutral, 10 for happy/positive
        {
            response.statusCode = 400;
            response.body = JSON.stringify({ message: "Bad request" });
        }
        else {
            const sql = `INSERT INTO  Agent_Feedback (AgentId, EventType, Feedback, Date) VALUES(?,?,?,?)`;
            const conDB = await rds.createConnectionwithDB(value.userid, true);
            const timezone = await rds.getTimezone(conDB)
            const timeNow = await rds.formatTimezone(timezone, new Date());
            const result = await rds.getRecordFromRDS(conDB, sql, [value.agentId, value.eventType, value.feedback, timeNow]);
            await rds.endConnection(conDB);
            if (result.affectedRows > 0) {
                response.statusCode = 200;
                response.body = JSON.stringify({ message: "Feedback inserted successfully" });
            }
        }
        callback(null, response);
    }
    catch (error) {
        console.log("Error in login logout feedback insertion", error);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
}