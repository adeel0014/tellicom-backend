const rds = require('rds');
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    try {
        const schema = Joi.object({
            userid: Joi.string().required(),
            adminUserid: Joi.string().max(50).required(),
            username: Joi.string().max(50).required()
        }).unknown(true);
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }
        conDB = await rds.createConnectionwithDB(value.userid, true);
        const checkSql = `SELECT id FROM Admin_users WHERE userid = ?;`;
        const existing = await rds.getRecordFromRDS(conDB, checkSql, [value.adminUserid]);
        if (existing?.length > 0)           {
            await rds.endConnection(conDB);
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Admin user already exists, skipped.");
        }
        const insertSql = `INSERT INTO Admin_users (username, userid) VALUES (?, ?);`;
        await rds.getRecordFromRDS(conDB, insertSql, [value.username, value.adminUserid]);
        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Admin user created successfully!");
    } catch (error) {
        console.log("Error while creating Admin user:", { error, event: requestBody });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};
