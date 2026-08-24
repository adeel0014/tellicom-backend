const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

exports.handler = async (event, context, callback) => {
    console.log("Event Body:", event.body);
    
    try {
        // Parse and validate payload
        const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        if (event.requestContext.authorizer.role === "Agent") {
            body.agentId = event.requestContext.authorizer.agentId;
            body.role = event.requestContext.authorizer.role;
        }
        const schema = Joi.object({
            userid: Joi.string().required(),
            agentId: Joi.string(),
            routingProfileId: Joi.string(),
            level: Joi.string().valid("Form", "Section", "Question").required(),
            interval: Joi.string().valid("YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS").required(),
            channel: Joi.string().valid("VOICE", "CHAT").optional(),
            evaluationFormId: Joi.when("level", {
                is: Joi.valid("Section", "Question"),
                then: Joi.string().required(),
                otherwise: Joi.string().optional(),
            }),
            sectionId: Joi.when("level", {
                is: "Question",
                then: Joi.string().required(),
                otherwise: Joi.string().optional(),
            }),
        }).or("agentId", "routingProfileId").unknown(true);

        const { error, value } = schema.validate({ ...body, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }
        // Calculate intervals
        const { startDate, endDate, prevStartDate, prevEndDate } = await getIntervals(value.userid, value.interval);

        // Build SQL, params and fetch evaluation scorecard stats
        const scorecardStats = await fetchEvaluationScorecardStats(
            value, startDate, endDate, prevStartDate, prevEndDate
        );

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Evaluation scorecard data fetched successfully.",
            scorecardStats
        );
    } catch (error) {
        console.log("Error in evaluation scorecard lambda:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

// Calculate intervals
const getIntervals = async (userId, interval) => {
    try {
        const conDB = await rds.createConnectionwithDB(userId, true);
        const timezone = await rds.getTimezone(conDB);
        if (!timezone) {
            await rds.endConnection(conDB);
            console.log("TimeZone not found!", timezone);
            throw new Error("TimeZone not found!");
        }
        await rds.endConnection(conDB);

        // Get current day start and end in user's timezone
        const userStartOfDay = moment().tz(timezone).startOf("day");
        const userEndOfDay = moment().tz(timezone).endOf("day");

        // Convert to UTC
        const todayStartUTC = userStartOfDay.clone().utc();
        const todayEndUTC = userEndOfDay.clone().utc();

        let startDate, endDate, prevStartDate, prevEndDate;
        switch (interval) {
            case "YESTERDAY":
                startDate = todayStartUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                endDate = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                prevStartDate = todayStartUTC.clone().subtract(2, "days").format("YYYY-MM-DD HH:mm:ss");
                prevEndDate = todayEndUTC.clone().subtract(2, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            case "LAST_7_DAYS":
                startDate = todayStartUTC.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
                endDate = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                prevStartDate = todayStartUTC.clone().subtract(14, "days").format("YYYY-MM-DD HH:mm:ss");
                prevEndDate = todayEndUTC.clone().subtract(8, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            case "LAST_30_DAYS":
                startDate = todayStartUTC.clone().subtract(30, "days").format("YYYY-MM-DD HH:mm:ss");
                endDate = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                prevStartDate = todayStartUTC.clone().subtract(60, "days").format("YYYY-MM-DD HH:mm:ss");
                prevEndDate = todayEndUTC.clone().subtract(31, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            default:
                throw new Error("Invalid interval");
        }
        return { startDate, endDate, prevStartDate, prevEndDate };
    } catch (error) {
        console.log("Error while getting Intervals:", { error, userId, interval });
        throw error;
    }
};

// Fetch evaluation scorecard stats for current and previous intervals
const fetchEvaluationScorecardStats = async (value, startDate, endDate, prevStartDate, prevEndDate) => {
    let conDB;
    try {
        let response;
        let whereClauseArr = [];
        let params = [];

        if (value.agentId) {
            whereClauseArr.push("e.AgentId = ?");
            params.push(value.agentId);
        }
        if (value.evaluationFormId) {
            whereClauseArr.push("e.EvaluationFormId = ?");
            params.push(value.evaluationFormId);
        }
        if (value.level === "Question" && value.sectionId) {
            whereClauseArr.push("q.section_id = ?");
            params.push(value.sectionId);
        }

        const whereClause = whereClauseArr.length ? whereClauseArr.join(" AND ") + " AND " : "";

        let rcdExistClause = "";
        const rcdParams = [];
        if (value.routingProfileId || value.channel) {
            const rcdConditions = [];
            if (value.routingProfileId && !value.role) {
                rcdConditions.push("r.RoutingProfileId = ?");
                rcdParams.push(value.routingProfileId);
            }
            if (value.channel) {
                rcdConditions.push("r.ContactChannel = ?");
                rcdParams.push(value.channel);
            }
            rcdExistClause = ` AND EXISTS (
            SELECT 1 FROM Reporting_Call_Detail r
            WHERE r.ContactId = e.ContactId
              AND ${rcdConditions.join(" AND ")}
          )`;
        }

        const finalParamsBase = [...params, startDate, endDate, ...rcdParams];
        const finalParamsPrev = [...params, prevStartDate, prevEndDate, ...rcdParams];

        // -------- FORM LEVEL --------
        if (value.level === "Form") {
            const formSQL = `
          SELECT 
            e.EvaluationFormId AS form_id,
            e.FormTitle AS form_title,
            ROUND(AVG(e.EvaluationScore), 2) AS avg_score,
            ROUND(
              SUM(CASE WHEN e.AutomaticFail = 1 THEN 1 ELSE 0 END) 
              / NULLIF(COUNT(DISTINCT e.EvaluationId), 0) * 100, 2
            ) AS auto_fail_percent,
            COUNT(DISTINCT e.EvaluationId) AS evaluations_performed
          FROM Evaluations e
          WHERE ${whereClause} e.EvaluationPerformedDate BETWEEN ? AND ?
          ${rcdExistClause}
          GROUP BY e.EvaluationFormId, e.FormTitle
        `;

            conDB = await rds.createConnectionwithDB(value.userid, true);
            const [currentRes, prevRes] = await Promise.all([
                rds.getRecordFromRDS(conDB, formSQL, finalParamsBase),
                rds.getRecordFromRDS(conDB, formSQL, finalParamsPrev)
            ]);
            await rds.endConnection(conDB);
            const priorMap = new Map(prevRes.map(r => [r.form_id, r.avg_score != null ? parseFloat(r.avg_score) : null]));

            // ai_generated_code: filter out form records where avg evaluation score is null
            response = {
                results: currentRes
                    .filter((r) => r.avg_score != null)
                    .map((r) => ({
                        evaluationFormId: r.form_id,
                        formTitle: r.form_title,
                        avgScore: parseFloat(r.avg_score),
                        autoFailPercent: r.auto_fail_percent != null ? parseFloat(r.auto_fail_percent) : null,
                        priorAvgScore: priorMap.has(r.form_id) ? priorMap.get(r.form_id) : null
                    })),
            };
        }

        // -------- SECTION LEVEL --------
        else if (value.level === "Section") {
            // ai_generated_code: fetch raw per-question rows; GROUP BY and avg are handled in JS (same pattern as topAttributeStats)
            const sectionSQL = `
          SELECT
            e.EvaluationId,
            e.EvaluationFormId AS form_id,
            q.section_id,
            es.title AS section_title,
            q.score
          FROM Evaluations e
          JOIN Evaluation_Questions q ON q.evaluation_id = e.EvaluationId
          JOIN Evaluation_Sections es ON es.evaluation_id = e.EvaluationId AND es.section_id = q.section_id
          WHERE ${whereClause} e.EvaluationPerformedDate BETWEEN ? AND ?`;

            conDB = await rds.createConnectionwithDB(value.userid, true, 'IQ');
            const [currentRows, prevRows] = await Promise.all([
                rds.getRecordFromRDS(conDB, sectionSQL, finalParamsBase),
                rds.getRecordFromRDS(conDB, sectionSQL, finalParamsPrev)
            ]);
            await rds.endConnection(conDB);

            // ai_generated_code: aggregate raw rows into per-section averages in JS
            const currentRes = aggregateSectionRows(currentRows);
            const prevRes    = aggregateSectionRows(prevRows);

            const priorMap = new Map(prevRes.map(r => [r.section_id, r.score]));

            response = {
                evaluationFormId: value.evaluationFormId,
                sections: currentRes.map((r) => ({
                    sectionId: r.section_id,
                    sectionTitle: r.section_title,
                    avgScore: r.score,
                    autoFailPercent: null,
                    priorAvgScore: priorMap.get(r.section_id) ?? null
                })),
            };
        }

        // -------- QUESTION LEVEL --------
        else if (value.level === "Question") {
            // ai_generated_code: fetch raw per-question rows; GROUP BY and HAVING are handled in JS (same pattern as topAttributeStats)
            const questionSQL = `
          SELECT
            e.EvaluationId,
            e.EvaluationFormId AS form_id,
            q.section_id,
            q.question_id,
            q.question_text AS question_title,
            q.score
          FROM Evaluations e
          JOIN Evaluation_Questions q ON q.evaluation_id = e.EvaluationId
          WHERE ${whereClause} e.EvaluationPerformedDate BETWEEN ? AND ?`;

            conDB = await rds.createConnectionwithDB(value.userid, true, 'IQ');
            const [currentRows, prevRows] = await Promise.all([
                rds.getRecordFromRDS(conDB, questionSQL, finalParamsBase),
                rds.getRecordFromRDS(conDB, questionSQL, finalParamsPrev)
            ]);
            await rds.endConnection(conDB);

            // ai_generated_code: aggregate raw rows into per-question averages in JS, null scores (notApplicable) are excluded
            const currentRes = aggregateQuestionRows(currentRows);
            const prevRes = aggregateQuestionRows(prevRows);

            const priorMap = new Map(prevRes.map(r => [r.question_id, r.score]));

            response = {
                evaluationFormId: value.evaluationFormId,
                sectionId: value.sectionId,
                questions: currentRes.map((r) => ({
                    questionId: r.question_id,
                    questionTitle: r.question_title,
                    avgScore: r.score,
                    autoFailPercent: null,
                    priorAvgScore: priorMap.get(r.question_id) ?? null
                })),
            };
        }

        return response;
    } catch (error) {
        console.log("Error while fetching evaluation scorecard stats from DB:", {
            error,
            value,
            startDate,
            endDate,
            prevStartDate,
            prevEndDate
        });
        throw error;
    }
};

// ai_generated_code: aggregate raw section rows into per-section avg scores in JS
// groups by section_id, collects only non-null scores, filters out sections with no scored answers
const aggregateSectionRows = (rows) => {
    const sectionMap = new Map();
    

    for (const row of rows) {
        if (!sectionMap.has(row.section_id)) {
            sectionMap.set(row.section_id, {
                section_id: row.section_id,
                section_title: row.section_title,
                scores: []
            });
        }
        // ai_generated_code: only push non-null score values so notApplicable questions don't skew the avg
        if (row.score != null) {
            sectionMap.get(row.section_id).scores.push(parseFloat(row.score));
        }
    }

    // ai_generated_code: filter out sections where all scores were null
    return Array.from(sectionMap.values())
        .filter(s => s.scores.length > 0)
        .map(s => ({
            section_id: s.section_id,
            section_title: s.section_title,
            score: parseFloat((s.scores.reduce((sum, sc) => sum + sc, 0) / s.scores.length).toFixed(2))
        }));
};

// ai_generated_code: aggregate raw question rows into per-question avg scores in JS
// groups by question_id, collects only non-null scores, filters out questions with no scored answers
const aggregateQuestionRows = (rows) => {
    const questionMap = new Map();

    for (const row of rows) {
        if (!questionMap.has(row.question_id)) {
            questionMap.set(row.question_id, {
                question_id: row.question_id,
                question_title: row.question_title,
                scores: []
            });
        }
        // ai_generated_code: only push non-null score values so notApplicable/unsupported questions don't skew the avg
        if (row.score != null) {
            questionMap.get(row.question_id).scores.push(parseFloat(row.score));
        }
    }

    // ai_generated_code: filter out questions where all scores were null
    return Array.from(questionMap.values())
        .filter(q => q.scores.length > 0)
        .map(q => ({
            question_id: q.question_id,
            question_title: q.question_title,
            score: parseFloat((q.scores.reduce((sum, sc) => sum + sc, 0) / q.scores.length).toFixed(2))
        }));
};
