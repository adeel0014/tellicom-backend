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
            role: Joi.string().optional(),
            agentId: Joi.string().when('role', { is: 'Agent', then: Joi.required(), otherwise: Joi.optional() }),
            evaluationFormId: Joi.string().optional(),
            interval: Joi.string().valid("YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS")
                .when('role', { is: 'Agent', then: Joi.required(), otherwise: Joi.optional().default("LAST_7_DAYS") })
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

        const { startDate, endDate, dailyIntervals } = await getInterval(value.userid, value.interval, value.role);

        // Build SQL and params and fetch stats
        const channelBasedEval = value.role === "Agent" ? await getAgentChannelBasedScore(value, startDate, endDate)
            : await fetchChannelBasedEvaluations(value, startDate, endDate, dailyIntervals);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Channel based evaluation stats fetched successfully!",
            channelBasedEval
        );
    } catch (error) {
        console.error("Error fetching channel based evaluations:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

// Calculate intervals
const getInterval = async (userId, interval, role) => {
    try {
        const conDB = await rds.createConnectionwithDB(userId, true);
        const timezone = await rds.getTimezone(conDB);
        if (!timezone) {
            await rds.endConnection(conDB);
            console.log("TimeZone not found!", timezone);
            throw new Error("TimeZone not found!");
        }
        await rds.endConnection(conDB);

        // Get start & end of today in user's timezone
        const userStartOfDay = moment().tz(timezone).startOf("day");
        const userEndOfDay = moment().tz(timezone).endOf("day");

        // Convert to UTC
        const todayStartUTC = userStartOfDay.clone().utc();
        const todayEndUTC = userEndOfDay.clone().utc();

        let startDate, endDate;
        if (role === "Agent") {
            switch (interval) {
                case "YESTERDAY":
                    startDate = todayStartUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                    endDate = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                    break;

                case "LAST_7_DAYS":
                    startDate = todayStartUTC.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
                    endDate = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                    break;

                case "LAST_30_DAYS":
                    startDate = todayStartUTC.clone().subtract(30, "days").format("YYYY-MM-DD HH:mm:ss");
                    endDate = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                    break;

                default:
                    throw new Error("Invalid interval");
            }
            return { startDate, endDate, dailyIntervals: [] };
        }

        // Build dailyIntervals for last 7 days if role is supervisor (excluding today)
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

        // Also determine and return startDate, endDate for the Last_7_days in UTC
        startDate = userStartOfDay.clone().subtract(7, "days").utc().format("YYYY-MM-DD HH:mm:ss");
        endDate = userEndOfDay.clone().subtract(1, "days").utc().format("YYYY-MM-DD HH:mm:ss");

        return { startDate, endDate, dailyIntervals };
    } catch (error) {
        console.log("Error in getting Interval:", { error, userId });
        throw error;
    }
};

// Fetch channel based evaluation stats for provided interval
const fetchChannelBasedEvaluations = async (value, startDate, endDate, dailyIntervals) => {
    try {
        let whereClauseArr = [];
        let params = [];

        if (value.agentId) {
            whereClauseArr.push("e.AgentId = ?");
            params.push(value.agentId);
        }
        if (value.routingProfileId && !value.role) {
            whereClauseArr.push("RCD.RoutingProfileId = ?");
            params.push(value.routingProfileId);
        }
        if (value.evaluationFormId) {
            whereClauseArr.push("e.EvaluationFormId = ?");
            params.push(value.evaluationFormId);
        }

        const whereClause = whereClauseArr.length ? whereClauseArr.join(" AND ") + " AND " : "";

        const baseSql = `
            SELECT e.EvaluationPerformedDate AS evaluationDate, 
            RCD.ContactChannel AS Channel, e.EvaluationScore AS evaluationScore
            FROM Evaluations e
            INNER JOIN Reporting_Call_Detail RCD ON e.ContactId = RCD.ContactId
            WHERE ${whereClause} RCD.ContactChannel IN ("VOICE","CHAT") AND e.EvaluationPerformedDate BETWEEN ? AND ?`;

        const conDB = await rds.createConnectionwithDB(value.userid, true);
        const evaluationResp = await rds.getRecordFromRDS(conDB, baseSql, [...params, startDate, endDate]);
        await rds.endConnection(conDB);
        return evaluationResp.length ? processChannelBasedEvaluations(evaluationResp, dailyIntervals) : [];
    } catch (error) {
        console.log("Error while fetching channel based evaluation stats:", { error, value, startDate, endDate });
        throw error;
    }
};

const processChannelBasedEvaluations = (evaluationStats, dailyIntervals) => {
    try {
        // Collect scores for each day and channel
        const dayChannelScores = {};

        // For each evaluation, find which interval it belongs to and group by Date and Channel
        evaluationStats.forEach(({ evaluationDate, Channel, evaluationScore }) => {
            const evalMoment = moment.utc(evaluationDate);
            for (const interval of dailyIntervals) {
                const start = moment.utc(interval.startUTC, "YYYY-MM-DD HH:mm:ss");
                const end = moment.utc(interval.endUTC, "YYYY-MM-DD HH:mm:ss");
                if (evalMoment.isBetween(start, end, undefined, '[]')) {
                    const key = `${interval.Date}_${Channel}`;
                    if (!dayChannelScores[key]) dayChannelScores[key] = [];
                    dayChannelScores[key].push(Number(parseFloat(evaluationScore).toFixed(2)));
                    break;
                }
            }
        });

        // Build the response array for each interval, for each channel, calculate average or set 0 if no score available
        const channels = ["CHAT", "VOICE"];
        const response = [];
        for (const interval of dailyIntervals) {
            for (const channel of channels) {
                const key = `${interval.Date}_${channel}`;
                const scores = dayChannelScores[key] || [];
                let avg = 0;
                if (scores.length) {
                    avg = scores.reduce((a, b) => a + b, 0) / scores.length;
                }
                response.push({
                    Date: interval.Date,
                    Channel: channel,
                    avgEvaluationScore: Number(avg.toFixed(2))
                });
            }
        }
        return response;
    } catch (error) {
        console.log("Error while processing channel based evaluations stats:", { error, evaluationStats, dailyIntervals });
        throw error;
    }
};
// Fetch average channel based evaluation stats for provided interval for agent
const getAgentChannelBasedScore = async (value, startDate, endDate) => {
    try {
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

        const whereClause = whereClauseArr.length ? whereClauseArr.join(" AND ") + " AND " : "";

        const evaluationSql = `
        SELECT 
            RCD.ContactChannel AS Channel,
            ROUND(AVG(e.EvaluationScore), 2) AS avgEvaluationScore
        FROM Evaluations e
        INNER JOIN Reporting_Call_Detail RCD ON e.ContactId = RCD.ContactId
        WHERE ${whereClause} RCD.ContactChannel IN ("VOICE","CHAT")
        AND e.EvaluationPerformedDate BETWEEN ? AND ?
        GROUP BY 
            RCD.ContactChannel
        ORDER BY 
            RCD.ContactChannel ASC;`;

        const conDB = await rds.createConnectionwithDB(value.userid, true);
        const evaluationData = await rds.getRecordFromRDS(conDB, evaluationSql, [...params, startDate, endDate]);
        await rds.endConnection(conDB);

        return evaluationData?.map(r => ({
            Channel: r.Channel,
            avgEvaluationScore: Number(parseFloat(r.avgEvaluationScore || 0).toFixed(2))
        }));
    } catch (error) {
        console.log("Error while fetching channel based evaluation stats for agent:", { error, value, startDate, endDate });
        throw error;
    }
};