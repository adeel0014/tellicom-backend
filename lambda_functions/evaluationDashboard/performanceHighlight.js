const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

exports.handler = async (event, context, callback) => {
    try {
        const userId = event.headers.userid || event.headers.Userid;

        const data = JSON.parse(event.body);

        const schema = Joi.object({
            routingProfileId: Joi.string().required(),
            evaluationFormId: Joi.string().optional(),
            channel: Joi.string().valid("VOICE", "CHAT").optional(),
            interval: Joi.string().valid("YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS").required(),
            rankingOrder: Joi.string().valid("TOP", "BOTTOM").required()
        }).unknown(true);

        const { error } = schema.validate(data);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }

        if (userId) {
            const conDB = await rds.createConnectionwithDB(userId, true);
            const { startDate, endDate } = await getIntervals(userId, data.interval);
            data.startDate = startDate;
            data.endDate = endDate;
            const performanceHighlightData = await GetPerformanceHighlight(conDB, data, callback);
            await rds.endConnection(conDB);

            return rds.apiSuccessResponse(
                callback,
                rds.apiResponseTypes.INFORMATION,
                rds.apiResponseCodes.OK_200,
                "Performance Highlights data fetched successfully.",
                {
                    interval: data.interval,
                    rankingOrder: data.rankingOrder,
                    agents: performanceHighlightData.map(agent => ({
                        agentId: agent.AgentId,
                        agentName: `${agent.FirstName} ${agent.LastName}`,
                        avgEvaluationScore: agent.avgEvaluationScore,
                        evaluationsPerformed: agent.evaluationsPerformed
                    }))
                }
            );
        } else {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
            );
        }
    } catch (e) {
        console.error("Error in performanceHighlight lambda:", { error, event });
        const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
            message: "Internal Server Error.",
            statusCode: rds.apiResponseCodes.SERVER_ERROR_500
        };
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.ERRORS,
            statusCode,
            message,
            error
        );
    }
};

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

        const userStartOfDay = moment().tz(timezone).startOf("day");
        const userEndOfDay = moment().tz(timezone).endOf("day");

        const todayStartUTC = userStartOfDay.clone().utc();
        const todayEndUTC = userEndOfDay.clone().utc();

        let startDate, endDate;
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
        return { startDate, endDate };
    } catch (error) {
        console.log("Error while getting Intervals:", { error, userId, interval });
        throw error;
    }
};

async function GetPerformanceHighlight(conDB, data, callback) {
    try {
        const { routingProfileId, evaluationFormId, channel, rankingOrder, startDate, endDate } = data;

        const conditions = [
            "Evaluations.EvaluationScore IS NOT NULL",
            "Users.RoutingProfileId = ?"
        ];
        const params = [routingProfileId];

        conditions.push("Evaluations.EvaluationPerformedDate BETWEEN ? AND ?");
        params.push(startDate, endDate);

        if (evaluationFormId) {
            conditions.push("Evaluations.EvaluationFormId = ?");
            params.push(evaluationFormId);
        }

        let joinReportingCallDetail = "";
        if (channel) {
            joinReportingCallDetail = "INNER JOIN Reporting_Call_Detail RCD ON Evaluations.ContactId = RCD.ContactId";
            conditions.push("RCD.ContactChannel = ?");
            params.push(channel);
        }

        const whereClause = `WHERE ${conditions.join(" AND ")}`;
        const scoreOrder = rankingOrder === "TOP" ? "DESC" : "ASC";

        const query = `
            SELECT 
                Evaluations.AgentId, 
                Users.FirstName,
                Users.LastName,
                ROUND(AVG(Evaluations.EvaluationScore), 2) AS avgEvaluationScore, 
                COUNT(*) AS evaluationsPerformed
            FROM Evaluations
            INNER JOIN Users ON Users.UserId = Evaluations.AgentId
            ${joinReportingCallDetail}
            ${whereClause}
            GROUP BY Evaluations.AgentId, Users.FirstName, Users.LastName
            ORDER BY avgEvaluationScore ${scoreOrder}, Users.FirstName ASC, Users.LastName ASC
            LIMIT 5;
        `;

        return await rds.getRecordFromRDS(conDB, query, params);
    } catch (error) {
        console.error("Error in performanceHighlight lambda:", { error });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
}
