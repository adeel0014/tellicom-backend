const rds = require("rds");
const Joi = require("rds/node_modules/joi");

const VALIDATION_SCHEMA = Joi.object({
    contactId: Joi.string().required(),
}).unknown(true);

exports.handler = async (event, _context, callback) => {
    console.log("Event queryStringParameters:", event.queryStringParameters);
    let conDB;
    try {
        const userId = event.headers.userid || event.headers.Userid;

        // GET request — payload comes from query string, not body
        const queryParams = event.queryStringParameters || {};
        const { error, value } = VALIDATION_SCHEMA.validate(queryParams);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }

        if (!userId) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided."
            );
        }

        conDB = await rds.createConnectionwithDB(userId, true);
        const evaluations = await fetchEvaluationsByContactId(value.contactId, conDB);
        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            evaluations.length
                ? "Contact evaluations fetched successfully."
                : "No evaluations found for the given contact.",
            evaluations
        );
    } catch (error) {
        console.error("Error while getting contact evaluations:", { error, event });
        if (conDB) {
            await rds.endConnection(conDB);
        }
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

/**
 * Fetch all evaluations for a given contactId from the Evaluations table.
 * Returns: EvaluationId, EvaluationScore, PerformedBy, FormTitle, EvaluationPerformedDate,
 *          CreatedBy, EvaluationStartTime
 * No pagination — a single contact will have a small bounded number of evaluations.
 */
const fetchEvaluationsByContactId = async (contactId, conDB) => {
    try {
        const query = `
            SELECT
                eval.EvaluationId            AS evaluationId,
                eval.EvaluationScore         AS evaluationScore,
                eval.PerformedBy             AS performedBy,
                eval.FormTitle               AS formTitle,
                eval.EvaluationPerformedDate AS evaluationPerformedDate,
                eval.CreatedBy               AS createdBy,
                eval.EvaluationStartTime     AS evaluationStartTime
            FROM Evaluations eval
            WHERE eval.ContactId = ?
            ORDER BY eval.EvaluationPerformedDate DESC`;

        const rows = await rds.getRecordFromRDS(conDB, query, [contactId]);
        console.log(`[getEvaluationsByContact] contactId: ${contactId}, records found: ${rows.length}`);

        return rows.map(row => ({
            evaluationId:            row.evaluationId,
            evaluationScore:         row.evaluationScore != null ? parseFloat(row.evaluationScore) : null,
            performedBy:             row.performedBy             ?? null,
            formTitle:               row.formTitle               ?? null,
            evaluationPerformedDate: row.evaluationPerformedDate ?? null,
            createdBy:               row.createdBy               ?? null,
            evaluationStartTime:     row.evaluationStartTime     ?? null
        }));
    } catch (error) {
        console.error("Error fetching evaluations by contactId:", { error, contactId });
        throw error;
    }
};
