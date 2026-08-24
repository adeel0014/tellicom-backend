const rds = require('rds');
let conDB;
exports.handler = async (event) => {
    try {
        const records = event.Records;
        const dbCredentials = await rds.getSecret(process.env.secretName);
        conDB = await rds.createConnectionwithDB(JSON.parse(dbCredentials));
        let sentimentInserts  = [];
        let summaryInserts  = [];
        for (const record of records) {
            const payload = JSON.parse(
                Buffer.from(record.kinesis.data, "base64").toString()
            );
            const eventType = payload.Channel === "VOICE" ? payload.EventType : payload.StreamingEventType;

            if (eventType === 'SEGMENTS') {
                const batchInserts = processSentimentsForBatch(payload);
                sentimentInserts = sentimentInserts.concat(batchInserts.sentimentsData);
                summaryInserts = summaryInserts.concat(batchInserts.summaryData);
            }
        }
        if (sentimentInserts.length > 0) {
            const sentimentQuery = `INSERT INTO Sentiment (ContactId, Sentiment, ParticipantRole) VALUES`;
            await executeBatchInsert(sentimentQuery, sentimentInserts);
        }
        if (summaryInserts.length > 0) {
            // Deduplicate by ContactId — Kinesis at-least-once delivery can produce
            // multiple SEGMENTS events with the same PostContactSummary in one batch.
            const seenContactIds = new Set();
            const uniqueSummaryInserts = summaryInserts.filter(row => {
                const contactId = row[0];
                if (seenContactIds.has(contactId)) return false;
                seenContactIds.add(contactId);
                return true;
            });
            const summaryQuery = `INSERT INTO Post_Contact_Analytics (ContactId, Channel, Summary) VALUES`;
            await executeBatchUpsert(summaryQuery, uniqueSummaryInserts);
        }
        await rds.endConnection(conDB);
        return {
            statusCode: 200,
            message: "Real-time data Processed Successfully!"
        };
    } catch (error) {
        console.error("Error while processing real-time data:", { error, event });
        return {
            statusCode: 500,
            message: "Error processing the request"
        };
    }
};

const processSentimentsForBatch = (realTimeData) => {
    try {
        const { Channel, ContactId, Segments } = realTimeData;
        const sentimentMap = {
            'NEUTRAL': 0,
            'NEGATIVE': -1,
            'POSITIVE': 1,
            'MIXED': 2
        };
        const sentimentsData = [];
        const summaryData = [];
        for (const segment of Segments) {
            const { Transcript, PostContactSummary } = segment;
            if (Transcript?.Sentiment && Transcript?.ParticipantRole) {
                const sentimentValue = sentimentMap[Transcript.Sentiment] ?? null;
                if (sentimentValue !== null && Transcript?.ParticipantRole) {
                    sentimentsData.push([ContactId, sentimentValue, Transcript.ParticipantRole]);
                }
            } else if (PostContactSummary?.Status === 'COMPLETED' && PostContactSummary?.Content) {
                summaryData.push([ContactId, Channel, PostContactSummary.Content]);
            }
        }
        return { sentimentsData, summaryData };
    } catch (error) {
        console.error("Error processing sentiments for batch:", { error, realTimeData });
        throw error;
    }
};

const executeBatchInsert = async (query, values) => {
    try {
        const placeholders = values.map(() => '(?, ?, ?)').join(',');
        const flatValues = values.flat();
        const batchQuery = `${query} ${placeholders}`;
        await rds.getRecordFromRDS(conDB, batchQuery, flatValues);
    } catch (error) {
        console.error("Error executing batch insert:", { error, query, values });
        throw error;
    }
};

const executeBatchUpsert = async (query, values) => {
    try {
        const placeholders = values.map(() => '(?, ?, ?)').join(',');
        const flatValues = values.flat();
        const batchQuery = `${query} ${placeholders}
                            ON DUPLICATE KEY UPDATE
                              Channel = VALUES(Channel),
                              Summary = VALUES(Summary)`;
        await rds.getRecordFromRDS(conDB, batchQuery, flatValues);
    } catch (error) {
        console.error("Error executing batch upsert:", { error, query, values });
        throw error;
    }
};