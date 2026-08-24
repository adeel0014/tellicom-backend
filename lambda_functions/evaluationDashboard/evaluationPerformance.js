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
        
        // Calculate intervals
        const { startDate, endDate, prevStartDate, prevEndDate } = await getIntervals(value.userid, value.interval);
        // Build SQL, params and fetch evaluation performance stats
        const performanceStats = await fetchEvaluationPerformanceStats(
            value, startDate, endDate, prevStartDate, prevEndDate
        );

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Evaluation performance data fetched successfully.",
            Object.keys(performanceStats)?.length === 0 ? {} : performanceStats
        );
    } catch (error) {
        console.log("Error in evaluationPerformance lambda:", { error, event });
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

// Fetch evaluation performance stats for current and previous intervals
const fetchEvaluationPerformanceStats = async (value, startDate, endDate, prevStartDate, prevEndDate) => {
    try {
        let whereClauseArr = [];
        let params = [];
        let joinClause = "";

        const hasRoutingOrChannel = value.routingProfileId || value.channel;

        if (value.agentId) {
            whereClauseArr.push("e.AgentId = ?");
            params.push(value.agentId);
        }
        if (value.routingProfileId && !value.role) {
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
            WHERE ${whereClause} e.EvaluationPerformedDate BETWEEN ? AND ?`;

        const conDB = await rds.createConnectionwithDB(value.userid, true);
        const [currentRes, prevRes] = await Promise.all([
            rds.getRecordFromRDS(conDB, baseSql, [...params, startDate, endDate]),
            rds.getRecordFromRDS(conDB, baseSql, [...params, prevStartDate, prevEndDate])
        ]);
        await rds.endConnection(conDB);

        const currentScore = currentRes[0]?.avgEvaluationScore ? Number(currentRes[0].avgEvaluationScore) : 0;
        const currentCount = currentRes[0]?.evaluationsPerformed ? Number(currentRes[0].evaluationsPerformed) : 0;
        const prevScore = prevRes[0]?.avgEvaluationScore ? Number(prevRes[0].avgEvaluationScore) : 0;
        const prevCount = prevRes[0]?.evaluationsPerformed ? Number(prevRes[0].evaluationsPerformed) : 0;

        // Return empty object if both intervals have no evaluations
        if (currentScore === 0 && currentCount === 0 && prevScore === 0 && prevCount === 0) {
            return {};
        }

        return {
            currentInterval: {
                startDate,
                endDate,
                avgEvaluationScore: currentScore,
                evaluationsPerformed: currentCount
            },
            previousInterval: {
                startDate: prevStartDate,
                endDate: prevEndDate,
                avgEvaluationScore: prevScore,
                evaluationsPerformed: prevCount
            }
        };
    } catch (error) {
        console.log("Error while fetching evaluation performance stats from DB:", { error, value, startDate, endDate, prevStartDate, prevEndDate });
        throw error;
    }
};