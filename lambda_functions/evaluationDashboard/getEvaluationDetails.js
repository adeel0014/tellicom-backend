const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Path Parameters:", event.pathParameters);
    try {
        // Parse path parameters
        const pathParams = event.pathParameters || {};
        
        const schema = Joi.object({
            userid: Joi.string().required(),
            evaluationId: Joi.string().required(),
        }).unknown(true);

        const { error, value } = schema.validate({ ...pathParams, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }

        // Fetch complete evaluation details
        const evaluationDetails = await fetchEvaluationDetails(value.userid, value.evaluationId);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Evaluation details fetched successfully.",
            evaluationDetails
        );
    } catch (error) {
        console.log("Error in getEvaluationDetails lambda:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

// Fetch complete evaluation details with sections and questions
const fetchEvaluationDetails = async (userid, evaluationId) => {
    let conDB;
    try {
        conDB = await rds.createConnectionwithDB(userid, true);

        // Single optimized query with JOINs to fetch all data
        const sql = `
            SELECT 
                e.EvaluationId AS evaluation_id,
                e.FormTitle AS evaluation_name,
                e.EvaluationScore AS overall_score,
                es.section_id,
                es.title AS section_title,
                es.avg_score AS section_avg_score,
                eq.question_id,
                eq.question_text,
                eq.answer_text,
                eq.percentage AS question_avg_score
            FROM Evaluations e
            LEFT JOIN Evaluation_Sections es ON e.EvaluationId = es.evaluation_id
            LEFT JOIN Evaluation_Questions eq ON es.evaluation_id = eq.evaluation_id AND es.section_id = eq.section_id
            WHERE e.EvaluationId = ?
            ORDER BY es.section_id, eq.question_id
        `;

        const results = await rds.getRecordFromRDS(conDB, sql, [evaluationId]);

        await rds.endConnection(conDB);

        // Check if evaluation exists
        if (!results || results.length === 0) {
            return {};
        }

        // Extract evaluation metadata from first row
        const evaluation = {
            evaluation_id: results[0].evaluation_id,
            name: results[0].evaluation_name,
            overall_score: results[0].overall_score
        };

        // Build sections map to deduplicate and group questions
        const sectionsMap = new Map();

        results.forEach(row => {
            // Skip rows without section data (shouldn't happen with LEFT JOIN, but defensive)
            if (!row.section_id) return;

            // Initialize section if not exists
            if (!sectionsMap.has(row.section_id)) {
                sectionsMap.set(row.section_id, {
                    sectionName: row.section_title,
                    sectionScore: row.section_avg_score ? parseFloat(row.section_avg_score) : null,
                    questions: []
                });
            }

            // Add question if it exists
            if (row.question_id) {
                sectionsMap.get(row.section_id).questions.push({
                    text: row.question_text,
                    answer: row.answer_text || null,
                    score: row.question_avg_score ? parseFloat(row.question_avg_score) : null
                });
            }
        });

        // Build final response
        const response = {
            evaluationId: evaluation.evaluation_id,
            name: evaluation.name,
            overallScore: evaluation.overall_score ? parseFloat(evaluation.overall_score) : null,
            sections: Array.from(sectionsMap.values())
        };

        return response;

    } catch (error) {
        if (conDB) await rds.endConnection(conDB);
        console.log("Error while fetching evaluation details from DB:", { error, userid, evaluationId });
        throw error;
    }
};