const rds = require('rds');
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    try {
        const schema = Joi.object({
            userid: Joi.string().required()
        }).unknown(true);
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }
        conDB = await rds.createConnectionwithDB(value.userid, true);
        const sql = `SELECT id, cognito_username AS username, created_at FROM Admin_Users ORDER BY created_at DESC;`;
        const result = await rds.getRecordFromRDS(conDB, sql, []);
        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Admin users fetched successfully!", result);
    } catch (error) {
        console.log("Error while getting Admin users:", { error, event: requestBody });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};
