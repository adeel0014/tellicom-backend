const rds = require('rds');
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Event:", { headers: event.headers });
    try {
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
        }).unknown(true);

        const { error, value } = schema.validate({ ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
        }
        const query = `SELECT DISTINCT EvaluationFormId, FormTitle FROM Evaluations WHERE FormTitle IS NOT NULL;`;
        const conDB = await rds.createConnectionwithDB(value.userid, true);
        const evaluationForms = await rds.getRecordFromRDS(conDB, query);
        await rds.endConnection(conDB);
        if (evaluationForms.length) {
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Evaluation Forms fetched successfully!", evaluationForms);
        } else {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.FLAG, 204, "No Evaluation Form Found!");
        }
    } catch (error) {
        console.error("Error while getting Evaluation Forms:", { error, event: event.headers });
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};