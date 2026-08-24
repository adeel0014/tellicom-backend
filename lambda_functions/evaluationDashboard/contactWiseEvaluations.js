const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");
const PAGE_SIZE = 50;
let conDB;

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
            page: Joi.number().integer().min(1).default(1),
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
        const { startDateUTC, endDateUTC } = await getIntervalDates(value.interval);

        // Get contact wise evaluations
        const { contactsCount, contactEvaluations } = await getContactWiseEvaluations(value, startDateUTC, endDateUTC);

        await rds.endConnection(conDB);
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            contactEvaluations?.length ?
                "Contact wise evaluation stats fetched successfully." : "No contact wise evaluation stats found.",
            {
                totalRecords: contactsCount,
                page: value.page,
                pageSize: PAGE_SIZE,
                records: contactEvaluations
            }
        );
    } catch (error) {
        console.error("Error while getting contact wise evaluations:", { error, event });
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
        // Get current day startTime and endTime in user's timezone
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
        console.log("Error calculating interval dates:", error);
        throw error;
    }
};

// Build and execute query to get contact wise evaluations stats
const getContactWiseEvaluations = async (value, startDate, endDate) => {
    try {
        const { where, params, joinClause } = buildContactFilters(value, startDate, endDate);
        const limit = PAGE_SIZE;
        const offset = (value.page - 1) * PAGE_SIZE;
        const { contactSQL, countSQL } = buildContactPaginationQueries(joinClause, where);

        const [contactIds, contactsCount] = await Promise.all([
            rds.getRecordFromRDS(conDB, contactSQL, [...params, limit, offset]),
            rds.getRecordFromRDS(conDB, countSQL, params)
        ]);
        if (!contactIds.length) return buildEmptyContactResponse(contactsCount);

        const selectedContactIds = contactIds.map(c => c.ContactId);
        const {
            evaluationsByContactSQL,
            contactDetailsSQL,
            postContactSentimentSQL,
            evaluationParams
        } = buildContactScopedQueries(selectedContactIds, value.evaluationFormId);

        const [evaluationRows, contactDetailsRows, sentimentRows] = await Promise.all([
            rds.getRecordFromRDS(conDB, evaluationsByContactSQL, evaluationParams),
            rds.getRecordFromRDS(conDB, contactDetailsSQL, [selectedContactIds]),
            rds.getRecordFromRDS(conDB, postContactSentimentSQL, [selectedContactIds])
        ]);

        if (!evaluationRows?.length || !contactDetailsRows?.length) return buildEmptyContactResponse(contactsCount);

        const contactMetaMap = buildContactMetaMap(contactDetailsRows);
        const sentimentMap = buildSentimentMap(sentimentRows);
        const evaluationsResp = mergeEvaluationRows(evaluationRows, contactMetaMap, sentimentMap);

        if (!evaluationsResp?.length) return buildEmptyContactResponse(contactsCount);

        return {
            contactsCount: contactsCount[0].totalContactCount,
            contactEvaluations: processEvaluationStats(evaluationsResp)
        };
    } catch (error) {
        console.log("Error fetching performed evaluations:", { error, value, startDate, endDate });
        throw error;
    }
};

const buildContactFilters = (value, startDate, endDate) => {
    const where = [];
    const params = [];
    let joinClause = "";

    if (value.agentId) {
        where.push("eval.AgentId = ?");
        params.push(value.agentId);
    }
    if (value.routingProfileId && value.role !== "Agent") {
        joinClause = "INNER JOIN Reporting_Call_Detail RCD ON eval.ContactId = RCD.ContactId";
        where.push("RCD.RoutingProfileId = ?");
        params.push(value.routingProfileId);
    }
    if (value.evaluationFormId) {
        where.push("eval.EvaluationFormId = ?");
        params.push(value.evaluationFormId);
    }
    if (value.channel) {
        if (!joinClause) {
            joinClause = "INNER JOIN Reporting_Call_Detail RCD ON eval.ContactId = RCD.ContactId";
        }
        where.push("RCD.ContactChannel = ?");
        params.push(value.channel);
    }
    where.push("eval.EvaluationPerformedDate BETWEEN ? AND ?");
    params.push(startDate, endDate);
    return { where, params, joinClause };
};

const buildContactPaginationQueries = (joinClause, where) => {
    // ai_generated_code: use GROUP BY + MAX date for stable/distinct contact pagination at scale
    const contactSQL = `
        SELECT
            eval.ContactId,
            MAX(eval.EvaluationPerformedDate) AS latestEvaluationPerformedDate
        FROM Evaluations eval
        ${joinClause}
        WHERE ${where.join(" AND ")}
        GROUP BY eval.ContactId
        ORDER BY latestEvaluationPerformedDate DESC
        LIMIT ?
        OFFSET ?`;

    // ai_generated_code: count grouped contacts to avoid DISTINCT over wide joined rows
    const countSQL = `
        SELECT COUNT(*) AS totalContactCount
        FROM (
            SELECT eval.ContactId
            FROM Evaluations eval
            ${joinClause}
            WHERE ${where.join(" AND ")}
            GROUP BY eval.ContactId
        ) groupedContacts;`;
    return { contactSQL, countSQL };
};

const buildContactScopedQueries = (selectedContactIds, evaluationFormId) => {
    const evaluationsByContactSQL = `
            SELECT
                eval.ContactId AS contactId,
                eval.EvaluationId AS evaluationId,
                eval.EvaluationScore,
                eval.FormTitle
            FROM Evaluations eval
            WHERE eval.ContactId IN (?) ${evaluationFormId ? " AND eval.EvaluationFormId = ? " : ""}
            ORDER BY eval.ContactId;`;

    const contactDetailsSQL = `
            SELECT
                RCD.ContactId AS contactId,
                RCD.ContactAddress AS contactName,
                RCD.InitiationTimestamp AS contactInitiationTime,
                RCD.ContactChannel AS contactChannel,
                RCD.InitiationMethod AS contactInitiationMethod,
                RCD.Feedback AS nps,
                RCD.RecordingId AS recordingId,
                RCD.UserId AS agentId,
                RCD.RoutingProfileId AS routingProfileId,
                RP.Name AS routingProfileName,
                u.FirstName AS firstName,
                u.LastName AS lastName
            FROM Reporting_Call_Detail RCD
            LEFT JOIN Users u ON RCD.UserId = u.UserId
            LEFT JOIN Routing_Profile RP ON RCD.RoutingProfileId = RP.RoutingProfileId AND RP.isDeleted = 0
            WHERE RCD.ContactId IN (?)
            ORDER BY RCD.ContactId, RCD.InitiationTimestamp;`;

    const postContactSentimentSQL = `
            SELECT
                p.ContactId,
                p.CustomerSentiment
            FROM PostContactSentiment p
            INNER JOIN (
                SELECT ContactId, MIN(Id) AS pick_id
                FROM PostContactSentiment
                WHERE ContactId IN (?)
                GROUP BY ContactId
            ) pick ON p.ContactId = pick.ContactId AND p.Id = pick.pick_id
            ORDER BY p.ContactId;`;

    const evaluationParams = evaluationFormId ? [selectedContactIds, evaluationFormId] : [selectedContactIds];
    return { evaluationsByContactSQL, contactDetailsSQL, postContactSentimentSQL, evaluationParams };
};

const buildEmptyContactResponse = (contactsCount) => ({
    contactsCount: contactsCount[0].totalContactCount,
    contactEvaluations: []
});

const buildContactMetaMap = (contactDetailsRows) => {
    // ai_generated_code: keep first RCD row per contact to preserve existing behavior
    const contactMetaMap = new Map();
    for (const row of contactDetailsRows) {
        if (!contactMetaMap.has(row.contactId)) {
            contactMetaMap.set(row.contactId, row);
        }
    }
    return contactMetaMap;
};

const buildSentimentMap = (sentimentRows) => {
    // ai_generated_code: keep first sentiment row already selected by MIN(Id)
    const sentimentMap = new Map();
    for (const row of sentimentRows) {
        if (!sentimentMap.has(row.ContactId)) {
            sentimentMap.set(row.ContactId, row.CustomerSentiment);
        }
    }
    return sentimentMap;
};

const mergeEvaluationRows = (evaluationRows, contactMetaMap, sentimentMap) => (
    evaluationRows
        .map((evalRow) => {
            const contactMeta = contactMetaMap.get(evalRow.contactId);
            if (!contactMeta) return null;

            return {
                contactId: contactMeta.contactId,
                contactName: contactMeta.contactName,
                contactInitiationTime: contactMeta.contactInitiationTime,
                contactChannel: contactMeta.contactChannel,
                contactInitiationMethod: contactMeta.contactInitiationMethod,
                nps: contactMeta.nps,
                recordingId: contactMeta.recordingId,
                agentId: contactMeta.agentId,
                routingProfileId: contactMeta.routingProfileId,
                routingProfileName: contactMeta.routingProfileName || null,
                customerSentiment: sentimentMap.get(evalRow.contactId) || null,
                evaluationId: evalRow.evaluationId,
                EvaluationScore: evalRow.EvaluationScore,
                FormTitle: evalRow.FormTitle,
                firstName: contactMeta.firstName || null,
                lastName: contactMeta.lastName || null
            };
        })
        .filter(Boolean)
);

const processEvaluationStats = (stats) => {
    try {
        const grouped = stats.reduce((acc, row) => {
            if (!acc[row.contactId]) {
                acc[row.contactId] = {
                    contactId: row.contactId,
                    contactName: row.contactName,
                    contactInitiationTime: row.contactInitiationTime,
                    contactChannel: row.contactChannel === "VOICE" ? row.contactInitiationMethod : row.contactChannel,
                    channelName: row.contactChannel,
                    nps: row.nps,
                    recordingId: row.recordingId,
                    customerSentiment: row.customerSentiment,
                    agentId: row.agentId || null,
                    routingProfileId: row.routingProfileId || null,
                    routingProfileName: row.routingProfileName || null,
                    agentName: row.firstName && row.lastName ? `${row.firstName} ${row.lastName}` : null,
                    evaluations: []
                };
            }

            // Build evaluation object dynamically
            const evaluationObj = {
                evaluationId: row.evaluationId,
                evaluationScore: row.EvaluationScore,
                formtitle: row.FormTitle
            };

            acc[row.contactId].evaluations.push(evaluationObj);
            return acc;
        }, {});

        const contactEvaluations = Object.values(grouped);
        // Sort contacts by contactInitiationTime in descending order
        contactEvaluations.sort((a, b) => new Date(b.contactInitiationTime) - new Date(a.contactInitiationTime));
        return contactEvaluations;
    } catch (error) {
        console.log("Error processing contact wise evaluation stats:", { error, stats });
        throw error;
    }
};