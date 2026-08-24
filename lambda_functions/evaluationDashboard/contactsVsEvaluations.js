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
            agentId: Joi.string(),
            routingProfileId: Joi.string(),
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
        };

        // Create DB connection
        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Calculate intervals using timezone
        const { startDateUTC, endDateUTC, startDateTZ, endDateTZ } = await getIntervalDates(value.interval);

        // Get Contacts Handled and Evaluations Performed in parallel
        const [ContactsHandled, EvaluationsPerformed] = await Promise.all([
            getContactsHandled(value, startDateTZ, endDateTZ),
            getEvaluationsPerformed(value, startDateUTC, endDateUTC)
        ]);

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "ContactsHandled vs EvaluationsPerformed data fetched successfully.",
            {
                ContactsHandled,
                EvaluationsPerformed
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
const getIntervalDates = async (interval) => {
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

        let startDateUTC, endDateUTC, startDateTZ, endDateTZ;
        switch (interval) {
            case "YESTERDAY":
                startDateUTC = todayStartUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                startDateTZ = userStartOfDay.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateTZ = userEndOfDay.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            case "LAST_7_DAYS":
                startDateUTC = todayStartUTC.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                startDateTZ = userStartOfDay.clone().subtract(7, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateTZ = userEndOfDay.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            case "LAST_30_DAYS":
                startDateUTC = todayStartUTC.clone().subtract(30, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateUTC = todayEndUTC.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                startDateTZ = userStartOfDay.clone().subtract(30, "days").format("YYYY-MM-DD HH:mm:ss");
                endDateTZ = userEndOfDay.clone().subtract(1, "days").format("YYYY-MM-DD HH:mm:ss");
                break;

            default:
                throw new Error("Invalid interval");
        }
        return { startDateUTC, endDateUTC, startDateTZ, endDateTZ };
    } catch (error) {
        console.log("Error calculating interval dates:", { error, interval });
        throw error;
    }
};

// Build and execute Contacts Handled query
const getContactsHandled = async (value, startDate, endDate) => {
    try {
        let whereClause = [];
        let params = [];
        if (value.agentId) {
            whereClause.push("UserId = ?");
            params.push(value.agentId);
        } 
        if (value.routingProfileId) {
            whereClause.push("RoutingProfileId = ?");
            params.push(value.routingProfileId);
        }
        if (value.channel) {
            whereClause.push("ContactChannel = ?");
            params.push(value.channel);
        }
        whereClause.push("InitiationTimestamp BETWEEN ? AND ?");
        params.push(startDate, endDate);

        const query = `SELECT COUNT(*) AS ContactsHandled
        FROM Reporting_Call_Detail
        WHERE ${whereClause.join(" AND ")}`;
        const result = await rds.getRecordFromRDS(conDB, query, params);
        return result[0]?.ContactsHandled ? Number(result[0].ContactsHandled) : 0;
    } catch (error) {
        console.log("Error fetching contacts handled:", { error, value, startDate, endDate });
        throw error;
    }
};

// Build and execute Evaluations Performed query
const getEvaluationsPerformed = async (value, startDate, endDate) => {
    try {
        let where = [], params = [], joinClause = "";
        const hasRoutingOrChannel = value.routingProfileId || value.channel;
        if (value.agentId) {
            where.push("e.AgentId = ?");
            params.push(value.agentId);
        } 
        if (value.routingProfileId) {
            where.push("RCD.RoutingProfileId = ?");
            params.push(value.routingProfileId);
        }
        if (value.evaluationFormId) {
            where.push("e.EvaluationFormId = ?");
            params.push(value.evaluationFormId);
        }
        if (value.channel) {
            where.push("RCD.ContactChannel = ?");
            params.push(value.channel);
        }
        where.push("e.EvaluationPerformedDate BETWEEN ? AND ?");
        params.push(startDate, endDate);

        if (hasRoutingOrChannel) {
            joinClause = "INNER JOIN Reporting_Call_Detail RCD ON e.ContactId = RCD.ContactId";
        }

        const query = `SELECT COUNT(*) AS EvaluationsPerformed
        FROM Evaluations e ${joinClause}
        WHERE ${where.join(" AND ")}`;
        const result = await rds.getRecordFromRDS(conDB, query, params);
        return result[0]?.EvaluationsPerformed ? Number(result[0].EvaluationsPerformed) : 0;
    } catch (error) {
        console.log("Error fetching performed evaluations:", { error, value, startDate, endDate });
        throw error;
    }
};
