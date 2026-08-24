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

        // create DB connection
        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Calculate intervals
        const { startDateUTC, endDateUTC, startDateTZ, endDateTZ } = await getIntervalDates(value.interval);


        // Get agent's evaluations and contacts info
        const [contactsData, evaluationsData] = await Promise.all([
            getContactsData(value, startDateTZ, endDateTZ),
            getEvaluationsData(value, startDateUTC, endDateUTC)
        ]);

        await rds.endConnection(conDB);

        // Process contacts and evaluations data
        const processedData = processAgentStats(contactsData, evaluationsData);
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Agent wise evaluation stats fetched successfully!",
            processedData
        );
    } catch (error) {
        console.error("Error in contactsVsEvaluations lambda:", { error, event });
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

// Get interval dates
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

// Build SQL and fetch contacts data
const getContactsData = async (value, startDate, endDate) => {
    try {
        let whereClause = [];
        let params = [];
        if (value.agentId) {
            whereClause.push("RCD.UserId = ?");
            params.push(value.agentId);
        } 
        if (value.routingProfileId) {
            whereClause.push("RCD.RoutingProfileId = ?");
            params.push(value.routingProfileId);
        }
        if (value.channel) {
            whereClause.push("RCD.ContactChannel = ?");
            params.push(value.channel);
        }
        whereClause.push("RCD.InitiationTimestamp BETWEEN ? AND ?");
        params.push(startDate, endDate);

        const query = `SELECT 
            COUNT(DISTINCT RCD.ContactId) AS contactsHandled, 
            RCD.UserId AS agentId, 
            AVG(RCD.Feedback) AS avgFeedback, 
            AVG(PCS.CustomerSentiment) AS avgCustomerSentiment,
            u.FirstName AS firstName, u.LastName AS lastName, u.UserName AS userName 
        FROM Reporting_Call_Detail RCD
        LEFT JOIN PostContactSentiment PCS ON RCD.ContactId = PCS.ContactId
        JOIN Users u ON RCD.UserId = u.UserId
        WHERE ${whereClause.join(" AND ")}
        GROUP BY RCD.UserId`;
        const result = await rds.getRecordFromRDS(conDB, query, params);
        return result.length ? result : [];
    } catch (error) {
        console.log("Error fetching Contacts data:", { error, value, startDate, endDate });
        throw error;
    }
};

// Build SQL and fetch evaluations data
const getEvaluationsData = async (value, startDate, endDate) => {
    try {
        let where = [], params = [], joinClause = "";
        if (value.agentId) {
            where.push("e.AgentId = ?");
            params.push(value.agentId);
        } 
        if (value.routingProfileId) {
            where.push("RCD.RoutingProfileId = ?");
            params.push(value.routingProfileId);
        }
        if (value.channel) {
            where.push("RCD.ContactChannel = ?");
            params.push(value.channel);
        }
        if (value.evaluationFormId) {
            where.push("e.EvaluationFormId = ?");
            params.push(value.evaluationFormId);
        }
        where.push("EvaluationPerformedDate BETWEEN ? AND ?");
        params.push(startDate, endDate);

        if (value.routingProfileId || value.channel) {
            joinClause = "INNER JOIN Reporting_Call_Detail RCD ON e.ContactId = RCD.ContactId";
        }

        const query = `SELECT AVG(e.EvaluationScore) AS avgEvaluationScore, 
        u.FirstName AS firstName, u.LastName AS lastName, u.UserName AS userName, 
        (SUM(CASE
            WHEN e.AutomaticFail = 1 
            THEN 1 ELSE 0 
            END) / COUNT(*)) * 100 AS autoFailPercent,
        e.AgentId AS agentId FROM Evaluations e 
        JOIN Users u ON e.AgentId = u.UserId
        ${joinClause}
        WHERE ${where.join(" AND ")} Group By e.AgentId`;
        const result = await rds.getRecordFromRDS(conDB, query, params);
        return result.length ? result : [];
    } catch (error) {
        console.log("Error fetching Evaluations Performed:", { error, value, startDate, endDate });
        throw error;
    }
};

// Merge contact and evaluationd data
const processAgentStats = (contactsData, evaluationsData) => {
    try {
        // Return empty array if both arrays are empty
        if (!contactsData?.length && !evaluationsData?.length) {
            return [];
        }
        const agentMap = new Map();

        // Set contact data in map
        if (contactsData.length) {
            contactsData.forEach(item => {
                agentMap.set(item.agentId, {
                    agentId: item.agentId,
                    contactsHandled: item.contactsHandled ? item.contactsHandled : 0,
                    avgFeedback: item.avgFeedback ? Number(parseFloat(item.avgFeedback).toFixed(2)) : null,
                    avgCustomerSentiment: item.avgCustomerSentiment ? Number(parseFloat(item.avgCustomerSentiment).toFixed(2)) : null,
                    avgEvaluationScore: null,
                    autoFailPercent: null,
                    firstName: item.firstName ? item.firstName : null,
                    lastName: item.lastName ? item.lastName : null,
                    userName: item.userName ? item.userName : null
                });
            });
        }

        // Merge evaluation data
        if (evaluationsData.length) {

            evaluationsData.forEach(item => {
                if (agentMap.has(item.agentId)) {
                    updateAgentData(agentMap.get(item.agentId), item);
                } else {
                    agentMap.set(item.agentId, createNewAgentData(item));
                }
            });
        }

        return Array.from(agentMap.values()).sort((a, b) => b.contactsHandled - a.contactsHandled);
    } catch (error) {
        console.log("Error processing agent evaluation data:", { error, contactsData, evaluationsData });
        throw error;
    }
};

// Helper to update existing agent
const updateAgentData = (agent, item) => {
    agent.avgEvaluationScore = roundValue(item.avgEvaluationScore);
    agent.autoFailPercent = roundValue(item.autoFailPercent);

    // Update names only if not already set
    agent.firstName = agent.firstName || item.firstName || null;
    agent.lastName = agent.lastName || item.lastName || null;
    agent.userName = agent.userName || item.userName || null;
};

// Helper to create new agent entry
const createNewAgentData = item => ({
    agentId: item.agentId,
    contactsHandled: 0,
    avgFeedback: null,
    avgCustomerSentiment: null,
    avgEvaluationScore: roundValue(item.avgEvaluationScore),
    autoFailPercent: roundValue(item.autoFailPercent),
    firstName: item.firstName ? item.firstName : null,
    lastName: item.lastName ? item.lastName : null,
    userName: item.userName ? item.userName : null
});

const roundValue = val => (val ? Number(parseFloat(val).toFixed(2)) : null);