const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");
let conDB;

exports.handler = async (event, context, callback) => {
    console.log("Event Body:", event.body);
    try {
        // Parse and validate payload
        const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const schema = Joi.object({
            userid: Joi.string().required(),
            routingProfileId: Joi.string(),
            agentId: Joi.string(),
            evaluationFormId: Joi.string().optional(),
            channel: Joi.string().valid("VOICE", "CHAT").optional(),
            interval: Joi.string().valid("YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS").required(),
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

        // Create DB connection
        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Calculate intervals using timezone
        const { startDateUTC, endDateUTC } = await getIntervals(value.interval);

        // Build SQL and params and fetch stats
        const { manualEvaluations, autoEvaluations } = await fetchEvaluationSourceComparison(
            value, startDateUTC, endDateUTC
        );

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Evaluation source comparison data fetched successfully!",
            {
                interval: value.interval,
                startDate: startDateUTC,
                endDate: endDateUTC,
                manualEvaluations,
                autoEvaluations
            }
        );
    } catch (error) {
        console.error("Error fetching evaluation source comparison:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

// Calculate intervals
const getIntervals = async (interval) => {
    try {
        const timezone = await rds.getTimezone(conDB);
        if (!timezone) {
            await rds.endConnection(conDB);
            console.log("TimeZone not found!", timezone);
            throw new Error("TimeZone not found!");
        }
        // Get current day start and end in user's timezone
        const userStartOfDay = moment().tz(timezone).startOf("day");
        const userEndOfDay = moment().tz(timezone).endOf("day");

        // Convert to UTC
        const todayStartUTC = userStartOfDay.clone().utc();
        const todayEndUTC = userEndOfDay.clone().utc();

        let startDateUTC, endDateUTC;
        switch (interval) {
            case "YESTERDAY":
                startDateUTC = todayStartUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            case "LAST_7_DAYS":
                startDateUTC = todayStartUTC.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            case "LAST_30_DAYS":
                startDateUTC = todayStartUTC.clone().subtract(30, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            default:
                throw new Error("Invalid interval");
        }
        return { startDateUTC, endDateUTC };
    } catch (error) {
        console.log("Error while getting Intervals:", { error, interval });
        throw error;
    }
};

// Fetch evaluation source comparison stats for provided interval
const fetchEvaluationSourceComparison = async (value, startDate, endDate) => {
    try {
        let whereClauseArr = [];
        let params = [];
        let joinClause = "";

        const hasRoutingOrChannel = value.routingProfileId || value.channel;

        if (value.agentId) {
            whereClauseArr.push("e.AgentId = ?");
            params.push(value.agentId);
        }
        if (value.routingProfileId) {
            whereClauseArr.push("RCD.RoutingProfileId = ?");
            params.push(value.routingProfileId);
        }
        if (value.channel) {
            whereClauseArr.push("RCD.ContactChannel = ?");
            params.push(value.channel);
        }
        if (value.evaluationFormId) {
            whereClauseArr.push("e.EvaluationFormId = ?");
            params.push(value.evaluationFormId);
        }

        if (hasRoutingOrChannel) {
            joinClause = "INNER JOIN Reporting_Call_Detail RCD ON e.ContactId = RCD.ContactId";
        }

        const whereClause = whereClauseArr.length ? whereClauseArr.join(" AND ") + " AND " : "";

        const baseSql = `
            SELECT AVG(e.EvaluationScore) AS avgEvaluationScore, COUNT(*) AS evaluationsPerformed
            FROM Evaluations e
            ${joinClause}
            WHERE ${whereClause} e.AutoEvaluated = ? AND e.EvaluationPerformedDate BETWEEN ? AND ?`;


        const [manualEvaluation, autoEvaluation] = await Promise.all([
            rds.getRecordFromRDS(conDB, baseSql, [...params, 0, startDate, endDate]),
            rds.getRecordFromRDS(conDB, baseSql, [...params, 1, startDate, endDate])
        ]);

        return {
            manualEvaluations: {
                avgEvaluationScore: manualEvaluation[0]?.avgEvaluationScore ? parseFloat(Number(manualEvaluation[0].avgEvaluationScore).toFixed(2)) : 0,
                evaluationsPerformed: manualEvaluation[0]?.evaluationsPerformed ? Number(manualEvaluation[0].evaluationsPerformed) : 0
            },
            autoEvaluations: {
                avgEvaluationScore: autoEvaluation[0]?.avgEvaluationScore ? parseFloat(Number(autoEvaluation[0].avgEvaluationScore).toFixed(2)) : 0,
                evaluationsPerformed: autoEvaluation[0]?.evaluationsPerformed ? Number(autoEvaluation[0].evaluationsPerformed) : 0
            }
        };
    } catch (error) {
        console.log("Error while fetching evaluation source comparison stats:", { error, value, startDate, endDate });
        throw error;
    }
};