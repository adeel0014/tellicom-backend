const rds = require('rds');
const Joi = require("rds/node_modules/joi");
let conDB;
exports.handler = async (event, context, callback) => {
    console.log("Event:", event.body);
    try {
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
            contactIds: Joi.array().items(Joi.string().required()).min(1).required(),
        }).unknown(true);
        const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({ ...body, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
        }
        conDB = await rds.createConnectionwithDB(value.userid, true);
        const sentimentsData = await getRealTimeSentiments(value.contactIds);
        await rds.endConnection(conDB);
        if (sentimentsData?.length) {
            const processedSentiments = processRealTimeSentiments(sentimentsData);
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Sentiments fetched successfully.", processedSentiments);
        } else {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.FLAG, 204, "Data is not retrieved");
        }
    } catch (error) {
        console.log("Error while fetching sentiments ", error);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};

const processRealTimeSentiments = (sentiments) => {
    try {
        return sentiments.map(sentiment => {
            const customerOverallSentiment = calculateOverallSentiment(
                sentiment.CustomerPositiveCount,
                sentiment.CustomerNegativeCount,
                sentiment.CustomerNeutralCount
            );
            const agentOverallSentiment = calculateOverallSentiment(
                sentiment.AgentPositiveCount,
                sentiment.AgentNegativeCount,
                sentiment.AgentNeutralCount
            );
            return {
                contactId: sentiment.ContactId,
                customerNeutralCount: sentiment.CustomerNeutralCount,
                customerPositiveCount: sentiment.CustomerPositiveCount,
                customerNegativeCount: sentiment.CustomerNegativeCount,
                customerMixedCount: sentiment.CustomerMixedCount,
                customerOverallSentiment,
                agentNeutralCount: sentiment.AgentNeutralCount,
                agentPositiveCount: sentiment.AgentPositiveCount,
                agentNegativeCount: sentiment.AgentNegativeCount,
                agentMixedCount: sentiment.AgentMixedCount,
                agentOverallSentiment
            };
        });
    } catch (error) {
        console.log("Error while processing sentiments ", { error, sentiments });
        throw error;
    }
};

// Helper function to calculate overall sentiment
const calculateOverallSentiment = (positiveCount, negativeCount, neutralCount) => {
    try {
        // Return null if all sentiment values are zero (no sentiment data).
        if ((+positiveCount === 0 && +negativeCount === 0 && +neutralCount === 0) || (positiveCount === null && negativeCount === null && neutralCount === null)) return null;

        // Return 0 for neutral sentiment:
        // - If positive equals negative (tie), or
        // - If neutral is greater than both positive and negative.
        if (+positiveCount === +negativeCount || +neutralCount > Math.max(+positiveCount, +negativeCount)) return 0;

        // Return 1 for positive sentiment if it dominates, otherwise return -1 for negative sentiment.
        return +positiveCount > +negativeCount ? 1 : -1;
    } catch (error) {
        console.log("Error while calculating overall sentiment ", { error, positiveCount, negativeCount, neutralCount });
        throw error;
    }
};

const getRealTimeSentiments = async (contactIds) => {
    try {
        const queryToGetSentiment = `SELECT 
        ContactId, 
        SUM(CASE WHEN ParticipantRole = 'CUSTOMER' AND Sentiment = 0 THEN 1 ELSE 0 END) AS CustomerNeutralCount,
        SUM(CASE WHEN ParticipantRole = 'CUSTOMER' AND Sentiment = 1 THEN 1 ELSE 0 END) AS CustomerPositiveCount,
        SUM(CASE WHEN ParticipantRole = 'CUSTOMER' AND Sentiment = -1 THEN 1 ELSE 0 END) AS CustomerNegativeCount,
        SUM(CASE WHEN ParticipantRole = 'CUSTOMER' AND Sentiment = 2 THEN 1 ELSE 0 END) AS CustomerMixedCount,
        SUM(CASE WHEN ParticipantRole = 'AGENT' AND Sentiment = 0 THEN 1 ELSE 0 END) AS AgentNeutralCount,
        SUM(CASE WHEN ParticipantRole = 'AGENT' AND Sentiment = 1 THEN 1 ELSE 0 END) AS AgentPositiveCount,
        SUM(CASE WHEN ParticipantRole = 'AGENT' AND Sentiment = -1 THEN 1 ELSE 0 END) AS AgentNegativeCount,
        SUM(CASE WHEN ParticipantRole = 'AGENT' AND Sentiment = 2 THEN 1 ELSE 0 END) AS AgentMixedCount
    FROM Sentiment
    WHERE ContactId IN (?)
    GROUP BY ContactId;`;
        return await rds.getRecordFromRDS(conDB, queryToGetSentiment, [contactIds]);
    } catch (error) {
        console.log("Error while getting sentiments ", {
            error: error,
            contactIdsLength: contactIds.length
        });
        throw error;
    }
};