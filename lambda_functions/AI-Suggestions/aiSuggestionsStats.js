const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

exports.handler = async (event, context, callback) => {
    let conDB;
    try {
        const { UserId, interval, channel } = await validateRequest(event);
        conDB = await rds.createConnectionwithDB(UserId, true);
        const { startDateUTC, endDateUTC } = await getIntervalDates(conDB, interval);

        const stats = await getStats(conDB, startDateUTC, endDateUTC, channel);
        
        await rds.endConnection(conDB);
        
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Data Retrieved Successfully.",
            {
                interval,
                data: {
                    totalSuggestions: stats.totalSuggestions || 0,
                    editedSuggestions: stats.editedSuggestions || 0,
                    helpfulSuggestions: stats.helpfulSuggestions || 0,
                    notHelpfulSuggestions: stats.notHelpfulSuggestions || 0
                }
            }
        );
    } catch (error) {
        console.error("Error in GetAISuggestionsStats lambda:", { error, event });
        
        if (conDB) await rds.endConnection(conDB);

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
                .valid("email", "chat")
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
        channel: value.queryStringParameters.channel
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
        console.error("Error calculating interval dates:", { error, interval });
        throw error;
    }
}

async function getStats(conDB, startDateUTC, endDateUTC, channel) {
    try {
        let statsQuery = `
      SELECT 
        COUNT(*) AS totalSuggestions,
        COUNT(CASE WHEN isEdited = 1 THEN 1 END) AS editedSuggestions,
        COUNT(CASE WHEN helpFull = 1 THEN 1 END) AS helpfulSuggestions,
        COUNT(CASE WHEN notHelpFull = 1 THEN 1 END) AS notHelpfulSuggestions
        FROM AISuggestions
        WHERE createdAt BETWEEN ? AND ?
    `;
        
        let params = [startDateUTC, endDateUTC];
        
        if (channel && channel !='') {
            statsQuery += ` AND channel = ?`;
            params.push(channel);
        }
        
        const stats = await rds.getRecordFromRDS(conDB, statsQuery, params);
        return stats[0] || {};
    } catch (error) {
        console.error("Error while fetching AISuggestions stats:", { error, startDateUTC, endDateUTC });
        throw error;
    }
}
