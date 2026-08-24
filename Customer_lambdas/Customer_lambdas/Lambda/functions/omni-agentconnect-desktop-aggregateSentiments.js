const rds = require("rds");
let conDB;
exports.handler = async (event, context) => {
    try {
        const db_creds = await rds.getSecret(process.env.secretName);
        conDB = await rds.createConnectionwithDB(JSON.parse(db_creds));
        for (const record of event.Records) {
            const messageBody = JSON.parse(record.body);
            const contactId = messageBody.data;
            const sentimentData = await getAgentContactSentiments(contactId);
            if (!sentimentData) {
                console.log(`Agent Contact Sentiment not found!`);
                continue;
            }
            await processAndSaveSentiment(sentimentData);
        }
        await rds.endConnection(conDB);
        return {
            statusCode: 200,
            message: "Agent Sentiments Processed Successfully!"
        };
    }
    catch (error) {
        console.error('Error Fetching Sentiments:', { error, event });
        return {
            statusCode: 500,
            message: "Error processing the request"
        };
    }
};

const processAndSaveSentiment = async (sentimentData) => {
    try {
        const { UserId, AgentSentiment, CustomerSentiment } = sentimentData;
        if (AgentSentiment === null && CustomerSentiment === null) {
            console.log("Agent and Customer Sentiment are null. No update required.");
            return;
        }
        let agentSentimentCount = { positive: 0, negative: 0, neutral: 0 };
        let customerSentimentCount = { positive: 0, negative: 0, neutral: 0 };
        if (AgentSentiment !== null) {
            agentSentimentCount = getSentimentCount(AgentSentiment);
        }
        if (CustomerSentiment !== null) {
            customerSentimentCount = getSentimentCount(CustomerSentiment);
        }
        const sql = `INSERT INTO Agent_Stats (UserId,
        AgentPositiveSentimentCount,
        AgentNegativeSentimentCount,
        AgentNeutralSentimentCount,
        CustomerPositiveSentimentCount,
        CustomerNegativeSentimentCount,
        CustomerNeutralSentimentCount) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        AgentPositiveSentimentCount = COALESCE(AgentPositiveSentimentCount, 0) + COALESCE(VALUES(AgentPositiveSentimentCount), 0),
        AgentNegativeSentimentCount = COALESCE(AgentNegativeSentimentCount, 0) + COALESCE(VALUES(AgentNegativeSentimentCount), 0),
        AgentNeutralSentimentCount = COALESCE(AgentNeutralSentimentCount, 0) + COALESCE(VALUES(AgentNeutralSentimentCount), 0),
        CustomerPositiveSentimentCount = COALESCE(CustomerPositiveSentimentCount, 0) + COALESCE(VALUES(CustomerPositiveSentimentCount), 0),
        CustomerNegativeSentimentCount = COALESCE(CustomerNegativeSentimentCount, 0) + COALESCE(VALUES(CustomerNegativeSentimentCount), 0),
        CustomerNeutralSentimentCount = COALESCE(CustomerNeutralSentimentCount, 0) + COALESCE(VALUES(CustomerNeutralSentimentCount), 0);`;
        await rds.getRecordFromRDS(conDB, sql, [
            UserId,
            agentSentimentCount.positive,
            agentSentimentCount.negative,
            agentSentimentCount.neutral,
            customerSentimentCount.positive,
            customerSentimentCount.negative,
            customerSentimentCount.neutral,
        ]);
    } catch (error) {
        console.log("Error while processing and inserting sentiments in DB:", { error, sentimentData });
        throw error;
    }
};

const getSentimentCount = (sentiment) => {
    return {
        positive: sentiment > 0 ? 1 : 0,
        negative: sentiment < 0 ? 1 : 0,
        neutral: sentiment === 0 ? 1 : 0,
    };
};

const getAgentContactSentiments = async (contactId) => {
    try {
        const sql = `SELECT cd.ContactId, cd.UserId, pcs.AgentSentiment, pcs.CustomerSentiment
        FROM Call_Detail cd INNER JOIN PostContactSentiment pcs ON cd.ContactId = pcs.ContactId
        WHERE cd.ContactId = ? AND cd.UserId IS NOT NULL LIMIT 1`;
        const result = await rds.getRecordFromRDS(conDB, sql, [contactId]);
        if (result?.length) {
            return result[0];
        } else {
            console.log("No agent contact sentiment found for contactId:", contactId);
            return false;
        }
    } catch (error) {
        console.log("Error while fetching Agent Contact Sentiment data from DB:", { error, contactId });
        throw error;
    }
};