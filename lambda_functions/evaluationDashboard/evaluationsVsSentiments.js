const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");
let conDB;

exports.handler = async (event, context, callback) => {
    console.log("Event Body:", event.body);
    try {
        // Parse and validate payload
        const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        if (event.requestContext.authorizer.role === "Agent") {
            body.agentId = event.requestContext.authorizer.agentId;
        }
        const schema = Joi.object({
            userid: Joi.string().required(),
            agentId: Joi.string().required(),
            evaluationFormId: Joi.string().optional(),
            channel: Joi.string().valid("VOICE", "CHAT").optional(),
        }).unknown(true);

        const { error, value } = schema.validate({ ...body, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        };

        // Create DB connection
        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Calculate intervals using timezone for LAST_7_DAYS
        const { startDateUTC, endDateUTC, startDateTZ, endDateTZ, dailyIntervals } = await getIntervalDates();

        // Get Customer Sentiments and Average Evaluation Score in parallel
        const [custSentiments, avgEvaluationScore] = await Promise.all([
            getCustomerSentiments(value, startDateTZ, endDateTZ),
            getAvgEvaluationScore(value, startDateUTC, endDateUTC, dailyIntervals)
        ]);

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "EvaluationScore Vs CustomerSentiments stats fetched successfully.",
            {
                custSentiments,
                avgEvaluationScore
            }
        );
    } catch (error) {
        console.error("Error while getting contacts vs evaluations:", { error, event });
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
    
// Get interval dates using timezone
const getIntervalDates = async () => {
    try {
        const timezone = await rds.getTimezone(conDB);
        if (!timezone) {
            await rds.endConnection(conDB);
            console.log("TimeZone not found!", timezone);
            throw new Error("TimeZone not found!");
        }
        // Get current day startTime and endTime in user's timezone
        const userStartOfDay = moment().tz(timezone).startOf("day");
        const userEndOfDay = moment().tz(timezone).endOf("day");

        // Convert to UTC
        const todayStartUTC = userStartOfDay.clone().utc();
        const todayEndUTC = userEndOfDay.clone().utc();

        // For LAST_7_DAYS
        const startDateUTC = todayStartUTC.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
        const endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
        const startDateTZ = userStartOfDay.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
        const endDateTZ = userEndOfDay.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");

        // Build dailyIntervals for last 7 days (excluding today)
        const dailyIntervals = [];
        for (let i = 7; i >= 1; i--) {
            const day = userStartOfDay.clone().subtract(i, "days");
            const startUTC = day.clone().utc().format("YYYY-MM-DD HH:mm:ss");
            const endUTC = day.clone().endOf("day").utc().format("YYYY-MM-DD HH:mm:ss");
            dailyIntervals.push({
                Date: day.format("YYYY-MM-DD"),
                startUTC,
                endUTC
            });
        }
        return { startDateUTC, endDateUTC, startDateTZ, endDateTZ, dailyIntervals };
    } catch (error) {
        console.log("Error calculating interval dates:", error);
        throw error;
    }
};

// Build and execute Customer Sentiments query
const getCustomerSentiments = async (value, startDate, endDate) => {
    try {
        let whereClause = [];
        let params = [];
        if (value.agentId) {
            whereClause.push("RCD.UserId = ?");
            params.push(value.agentId);
        }
        if (value.channel) {
            whereClause.push("RCD.ContactChannel = ?");
            params.push(value.channel);
        }
        whereClause.push("RCD.InitiationTimestamp BETWEEN ? AND ?");
        params.push(startDate, endDate);

        const query = `
        SELECT 
            DATE(RCD.InitiationTimestamp) AS Date,
            ROUND(AVG(PCS.CustomerSentiment), 2) AS avgCustomerSentiment
        FROM Reporting_Call_Detail RCD
        LEFT JOIN PostContactSentiment PCS ON RCD.ContactId = PCS.ContactId
        WHERE ${whereClause.join(" AND ")}
        GROUP BY Date
        ORDER BY Date ASC`;
        const sentimentResp = await rds.getRecordFromRDS(conDB, query, params);
        return sentimentResp?.length ? sentimentResp : [];
    } catch (error) {
        console.log("Error fetching customer sentiments:", { error, value, startDate, endDate });
        throw error;
    }
};

// Build and execute Evaluations Performed query
const getAvgEvaluationScore = async (value, startDate, endDate, dailyIntervals) => {
    try {
        let where = [], params = [], joinClause = "";
        if (value.agentId) {
            where.push("eval.AgentId = ?");
            params.push(value.agentId);
        }
        if (value.evaluationFormId) {
            where.push("eval.EvaluationFormId = ?");
            params.push(value.evaluationFormId);
        }
        if (value.channel) {
            joinClause = "INNER JOIN Reporting_Call_Detail RCD ON eval.ContactId = RCD.ContactId";
            where.push("RCD.ContactChannel = ?");
            params.push(value.channel);
        }
        where.push("eval.EvaluationPerformedDate BETWEEN ? AND ?");
        params.push(startDate, endDate);

        const query = `SELECT 
        eval.EvaluationScore AS avgEvaluationScore,
        eval.EvaluationPerformedDate AS evaluationDate
        FROM Evaluations eval ${joinClause}
        WHERE ${where.join(" AND ")}`;
        const evaluationResp = await rds.getRecordFromRDS(conDB, query, params);
        return evaluationResp?.length ? calculateAvgEvaluationScore(evaluationResp, dailyIntervals) : {};
    } catch (error) {
        console.log("Error fetching evaluations score:", { error, value, startDate, endDate, dailyIntervals });
        throw error;
    }
};

const calculateAvgEvaluationScore = (evaluationStats, dailyIntervals) => {
    try {
        // For each daily interval compute average of evaluation scores that fall into that interval
        const response = dailyIntervals.map(interval => {
            const start = moment.utc(interval.startUTC, "YYYY-MM-DD HH:mm:ss");
            const end = moment.utc(interval.endUTC, "YYYY-MM-DD HH:mm:ss");

            const scores = evaluationStats
                .filter(({ evaluationDate }) => {
                    const evalMoment = moment.utc(evaluationDate);
                    return evalMoment.isBetween(start, end, undefined, '[]');
                })
                .map(({ avgEvaluationScore }) => {
                    const parsed = parseFloat(avgEvaluationScore);
                    return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : 0;
                });

            const avg = scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)) : 0;
            return { Date: interval.Date, avgEvaluationScore: avg };
        });

        return response;
    } catch (error) {
        console.log("Error processing average evaluation score:", { error, evaluationStats, dailyIntervals });
        throw error;
    }
};