const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

exports.handler = async (event, context, callback) => {
    let conDB;
    try {
        const { UserId, interval, channel, queueId } = await validateRequest(event);
        conDB = await rds.createConnectionwithDB(UserId, true);
        const { startDateUTC, endDateUTC, startDateTZ, endDateTZ, dailyIntervals } = await getIntervalDates(conDB, interval);

        const [contextMetricsRaw, contactsHandled, flagResult, helpfulnessTrend] = await Promise.all([
            getContextMetrics(conDB, startDateUTC, endDateUTC, channel, queueId),
            getContactsHandled(conDB, startDateTZ, endDateTZ, channel, queueId),
            getFlaggedContactStats(conDB, startDateUTC, endDateUTC, channel, queueId),
            getHelpfulnessTrend(conDB, dailyIntervals, channel, queueId)
        ]);

        const totalContexts = flagResult.totalContexts;
        contextMetricsRaw.totalContexts = totalContexts;
        contextMetricsRaw.contactsHandled = contactsHandled;
        contextMetricsRaw.contextGenerationRate = contactsHandled > 0
            ? parseFloat(((totalContexts / contactsHandled) * 100).toFixed(2))
            : 0;

        const feedbackStats = buildFeedbackStats(contextMetricsRaw);

        const flaggedContactStats = flagResult.flagBreakdown.map(flag => ({
            ...flag,
            percentage: totalContexts > 0
                ? parseFloat(((flag.count / totalContexts) * 100).toFixed(2))
                : 0
        }));

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "AI Context Feedback metrics retrieved successfully.",
            {
                contextMetrics: {
                    totalContexts: contextMetricsRaw.totalContexts,
                    contactsHandled: contextMetricsRaw.contactsHandled,
                    contextGenerationRate: contextMetricsRaw.contextGenerationRate,
                    feedbackSubmitted: contextMetricsRaw.feedbackSubmitted,
                    veryHelpful: contextMetricsRaw.veryHelpful,
                    somewhatHelpful: contextMetricsRaw.somewhatHelpful,
                    notHelpful: contextMetricsRaw.notHelpful,
                    noContextDisplayed: contextMetricsRaw.noContextDisplayed
                },
                feedbackStats,
                flaggedContactStats,
                helpfulnessTrend
            }
        );

    } catch (error) {
        console.error("Error in getAIContextFeedbackMetrics lambda:", { error, event });
        if (conDB) await rds.endConnection(conDB);
        
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.ERRORS,
            rds.apiResponseCodes.SERVER_ERROR_500,
            error.message || "Internal Server Error.",
            error
        );
    }
};

async function validateRequest(event) {
    const schema = Joi.object({
        headers: Joi.object({
            userid: Joi.string().required()
        }).required(),
        queryStringParameters: Joi.object({
            interval: Joi.string()
                .valid("YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS")
                .required(),
            channel: Joi.string()
                .valid("CHAT", "VOICE")
                .allow("", null)
                .optional(),
            queueId: Joi.string()
                .allow("", null)
                .optional()
        }).required(),
    });

    const { error, value } = schema.validate(event, { allowUnknown: true });
    if (error) {
        const validationError = new Error("Validation failed");
        validationError.name = "ValidationError";
        validationError.details = error.details;
        throw validationError;
    }

    return {
        UserId: value.headers.userid,
        interval: value.queryStringParameters.interval,
        channel: value.queryStringParameters.channel,
        queueId: value.queryStringParameters.queueId
    };
}

async function getIntervalDates(conDB, interval) {
    try {
        const timezone = await rds.getTimezone(conDB);
        if (!timezone) {
            throw new Error("TimeZone not found!");
        }

        const userStartOfDay = moment().tz(timezone).startOf("day");
        const userEndOfDay = moment().tz(timezone).endOf("day");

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

        // Build daily intervals for last 7 days (excluding today) for helpfulness trend
        const dailyIntervals = [];
        for (let i = 7; i >= 1; i--) {
            const day = userStartOfDay.clone().subtract(i, "days");
            dailyIntervals.push({
                Date: day.format("YYYY-MM-DD"),
                startUTC: day.clone().utc().format("YYYY-MM-DD HH:mm:ss"),
                endUTC: day.clone().endOf("day").utc().format("YYYY-MM-DD HH:mm:ss")
            });
        }

        return { startDateUTC, endDateUTC, startDateTZ, endDateTZ, dailyIntervals };
    } catch (error) {
        console.error("Error calculating interval dates:", { error, interval });
        throw error;
    }
}

async function getContextMetrics(conDB, startDateUTC, endDateUTC, channel, queueId) {
    try {
        let sql = `
            SELECT 
                COUNT(*) as feedbackSubmitted,
                COUNT(CASE WHEN feedbackType = 'very_helpful' THEN 1 END) as veryHelpful,
                COUNT(CASE WHEN feedbackType = 'somewhat_helpful' THEN 1 END) as somewhatHelpful,
                COUNT(CASE WHEN feedbackType = 'not_helpful' THEN 1 END) as notHelpful,
                COUNT(CASE WHEN feedbackType = 'no_context_displayed' THEN 1 END) as noContextDisplayed
            FROM AIContextFeedback 
            WHERE createdAt BETWEEN ? AND ?
        `;
        
        let params = [startDateUTC, endDateUTC];
        
        if (channel && channel !== '') {
            sql += ` AND channel = ?`;
            params.push(channel);
        }
        
        if (queueId && queueId !== '') {
            sql += ` AND queueId = ?`;
            params.push(queueId);
        }

        const result = await rds.getRecordFromRDS(conDB, sql, params);
        return result[0] || {
            feedbackSubmitted: 0, veryHelpful: 0,
            somewhatHelpful: 0, notHelpful: 0,
            noContextDisplayed: 0
        };
    } catch (error) {
        console.error("Error in getContextMetrics:", { error, startDateUTC, endDateUTC });
        throw error;
    }
}

// ai_generated_code: shared ContactChannel/QueueId filter for Reporting_Call_Detail
function getReportingCallDetailChannelQueueClause(channel, queueId) {
    const filterParts = [];
    const bindVals = [];
    if (channel && channel !== '') {
        filterParts.push('ContactChannel = ?');
        bindVals.push(channel);
    } else {
        filterParts.push('ContactChannel IN (?, ?)');
        bindVals.push('VOICE', 'CHAT');
    }
    if (queueId && queueId !== '') {
        filterParts.push('QueueId = ?');
        bindVals.push(queueId);
    }
    return { clause: filterParts.length ? ` AND ${filterParts.join(' AND ')}` : '', params: bindVals };
}

// ai_generated_code: cap IN list size per query (avoid oversized SQL / planner issues)
const CONTACTS_HANDLED_ADDRESS_BATCH = 400;

// ai_generated_code: canonical first touch per address from MIN(InitiationTimestamp) rows (tie-break ContactId)
function buildFirstContactMetaByAddress(historyRows) {
    const groupedByAddress = new Map();
    for (const historyRow of historyRows) {
        const normAddr = historyRow.ContactAddress == null ? '' : String(historyRow.ContactAddress).trim();
        if (!normAddr) continue;
        if (!groupedByAddress.has(normAddr)) groupedByAddress.set(normAddr, []);
        groupedByAddress.get(normAddr).push(historyRow);
    }
    const firstTouchMap = new Map();
    for (const [normAddr, rowsForAddr] of groupedByAddress) {
        const earliestMs = Math.min(...rowsForAddr.map((row) => new Date(row.InitiationTimestamp).getTime()));
        const rowsAtEarliest = rowsForAddr.filter((row) => new Date(row.InitiationTimestamp).getTime() === earliestMs);
        const firstContactId = rowsAtEarliest.map((row) => String(row.ContactId)).sort()[0];
        firstTouchMap.set(normAddr, { minTsMs: earliestMs, minContactId: firstContactId });
    }
    return firstTouchMap;
}

// ai_generated_code: count window rows excluding global first interaction per ContactAddress; blank address counts as-is
function computeContactsHandledCount(windowRows, firstTouchMap) {
    let handled = 0;
    for (const winRow of windowRows) {
        const normAddr = winRow.ContactAddress == null ? '' : String(winRow.ContactAddress).trim();
        if (!normAddr) {
            handled++;
            continue;
        }
        const firstTouch = firstTouchMap.get(normAddr);
        if (!firstTouch) {
            handled++;
            continue;
        }
        const winTsMs = new Date(winRow.InitiationTimestamp).getTime();
        if (Number.isNaN(winTsMs) || Number.isNaN(firstTouch.minTsMs)) {
            handled++;
            continue;
        }
        if (winTsMs > firstTouch.minTsMs) {
            handled++;
            continue;
        }
        if (winTsMs === firstTouch.minTsMs && String(winRow.ContactId) !== firstTouch.minContactId) {
            handled++;
        }
    }
    return handled;
}

async function getContactsHandled(conDB, startDateTZ, endDateTZ, channel, queueId) {
    try {
        const channelQueue = getReportingCallDetailChannelQueueClause(channel, queueId);

        const rangeSql = `
            SELECT ContactId, ContactAddress, InitiationTimestamp
            FROM Reporting_Call_Detail
            WHERE InitiationTimestamp BETWEEN ? AND ?
            ${channelQueue.clause}
        `;
        const rangeBindVals = [startDateTZ, endDateTZ, ...channelQueue.params];
        const contactsInRange = await rds.getRecordFromRDS(conDB, rangeSql, rangeBindVals) || [];

        const distinctAddrs = [
            ...new Set(
                contactsInRange
                    .map((rec) => (rec.ContactAddress == null ? '' : String(rec.ContactAddress).trim()))
                    .filter((addr) => addr !== '')
            )
        ];

        let firstTouchMap = new Map();
        if (distinctAddrs.length > 0) {
            // ai_generated_code: no self-JOIN — load rows for window addresses only; first-touch in JS
            const historyRowsMerged = [];
            for (let batchStart = 0; batchStart < distinctAddrs.length; batchStart += CONTACTS_HANDLED_ADDRESS_BATCH) {
                const addrBatch = distinctAddrs.slice(batchStart, batchStart + CONTACTS_HANDLED_ADDRESS_BATCH);
                const inPlaceholders = addrBatch.map(() => '?').join(', ');
                const addrHistorySql = `
                    SELECT ContactAddress, ContactId, InitiationTimestamp
                    FROM Reporting_Call_Detail
                    WHERE ContactAddress IN (${inPlaceholders})
                    ${channelQueue.clause}
                `;
                const addrHistoryBinds = [...addrBatch, ...channelQueue.params];
                const batchRows = await rds.getRecordFromRDS(conDB, addrHistorySql, addrHistoryBinds) || [];
                historyRowsMerged.push(...batchRows);
            }
            firstTouchMap = buildFirstContactMetaByAddress(historyRowsMerged);
        }

        return computeContactsHandledCount(contactsInRange, firstTouchMap);
    } catch (error) {
        console.error("Error in getContactsHandled:", { error, startDateTZ, endDateTZ });
        throw error;
    }
}

function buildFeedbackStats(contextMetrics) {
    const { veryHelpful, somewhatHelpful, notHelpful, feedbackSubmitted } = contextMetrics;

    const feedbackBreakdown = [
        { feedbackType: "very_helpful", count: veryHelpful },
        { feedbackType: "somewhat_helpful", count: somewhatHelpful },
        { feedbackType: "not_helpful", count: notHelpful }
    ];

    const helpfulPercentage = feedbackSubmitted > 0
        ? parseFloat((((veryHelpful + somewhatHelpful) / feedbackSubmitted) * 100).toFixed(2))
        : 0;

    return { feedbackBreakdown, helpfulPercentage };
}

async function getFlaggedContactStats(conDB, startDateUTC, endDateUTC, channel, queueId) {
    try {
        // ai_generated_code: per-flag counts use distinct contacts; total row counts each contact once even if multiple flags
        const wherePartsF = ['f.CreatedAt BETWEEN ? AND ?'];
        const params = [startDateUTC, endDateUTC];
        if (channel && channel !== '') {
            wherePartsF.push('f.Channel = ?');
            params.push(channel);
        }
        if (queueId && queueId !== '') {
            wherePartsF.push('f.QueueId = ?');
            params.push(queueId);
        }
        const whereClause1 = wherePartsF.join(' AND ');
        const whereClause2 = wherePartsF.map((p) => p.replace(/\bf\./g, 'f2.')).join(' AND ');

        const sql = `
            SELECT 
                ri.IndicatorCode as flagType,
                COUNT(DISTINCT f.ContactId) as count
            FROM AIContextFlags f
            INNER JOIN AIRiskIndicators ri ON ri.Id = f.RiskIndicatorId
            WHERE ${whereClause1}
            GROUP BY ri.IndicatorCode

            UNION ALL

            SELECT 
                NULL as flagType,
                COUNT(DISTINCT f2.ContactId) as count
            FROM AIContextFlags f2
            WHERE ${whereClause2}
        `;

        const result = await rds.getRecordFromRDS(conDB, sql, [...params, ...params]) || [];
        const rollupRow = result.find(r => r.flagType === null);
        const totalContexts = rollupRow ? rollupRow.count : 0;
        const flagBreakdown = result.filter(r => r.flagType !== null);
        return { flagBreakdown, totalContexts };
    } catch (error) {
        console.error("Error in getFlaggedContactStats:", { error, startDateUTC, endDateUTC });
        throw error;
    }
}

async function getHelpfulnessTrend(conDB, dailyIntervals, channel, queueId) {
    try {
        const rangeStart = dailyIntervals[0].startUTC;
        const rangeEnd = dailyIntervals[dailyIntervals.length - 1].endUTC;

        let sql = `
            SELECT createdAt, feedbackType
            FROM AIContextFeedback
            WHERE createdAt BETWEEN ? AND ?
        `;
        let params = [rangeStart, rangeEnd];

        if (channel && channel !== '') {
            sql += ` AND channel = ?`;
            params.push(channel);
        }

        if (queueId && queueId !== '') {
            sql += ` AND queueId = ?`;
            params.push(queueId);
        }

        const rows = await rds.getRecordFromRDS(conDB, sql, params) || [];
        return processHelpfulnessTrend(rows, dailyIntervals);
    } catch (error) {
        console.error("Error in getHelpfulnessTrend:", { error, dailyIntervals });
        throw error;
    }
}

function processHelpfulnessTrend(rows, dailyIntervals) {
    const dayCounts = {};
    dailyIntervals.forEach(interval => {
        dayCounts[interval.Date] = { veryHelpfulCount: 0, somewhatHelpfulCount: 0, notHelpfulCount: 0, totalFeedback: 0 };
    });

    rows.forEach(({ createdAt, feedbackType }) => {
        const rowMoment = moment.utc(createdAt);
        for (const interval of dailyIntervals) {
            if (rowMoment.isBetween(moment.utc(interval.startUTC), moment.utc(interval.endUTC), undefined, '[]')) {
                const bucket = dayCounts[interval.Date];
                bucket.totalFeedback++;
                if (feedbackType === 'very_helpful') bucket.veryHelpfulCount++;
                else if (feedbackType === 'somewhat_helpful') bucket.somewhatHelpfulCount++;
                else if (feedbackType === 'not_helpful') bucket.notHelpfulCount++;
                break;
            }
        }
    });

    return dailyIntervals.map(interval => {
        const { veryHelpfulCount, somewhatHelpfulCount, notHelpfulCount, totalFeedback } = dayCounts[interval.Date];
        return {
            date: interval.Date,
            veryHelpfulCount,
            somewhatHelpfulCount,
            notHelpfulCount,
            helpfulnessRate: totalFeedback > 0
                ? parseFloat((((veryHelpfulCount + somewhatHelpfulCount) / totalFeedback) * 100).toFixed(2))
                : 0
        };
    });
}
