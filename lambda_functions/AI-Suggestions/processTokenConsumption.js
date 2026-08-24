/**
 * Token Consumption SQS Consumer Lambda
 *
 * Processes token consumption messages from SQS queue and stores them in the database.
 * This lambda is triggered by SQS events from the tokenConsumptionSQSURL queue.
 *
 * Message format expected from queue:
 * {
 *   llmConfigId: number,
 *   customerId: string,
 *   promptTokenCount: number,
 *   candidatesTokenCount: number,
 *   totalTokenCount: number,
 *   OmniManaged: boolean,
 *   monthYear: string,
 *   apiKey: string
 * }
 */

const rds = require("rds");

exports.handler = async (event, context) => {
    let conDB = null;

    try {
        console.log("Token consumption SQS event:", { recordCount: event.Records?.length });
        const { customerId } = JSON.parse(event.Records[0].body);
        // Create single database connection for all records
        conDB = await rds.createConnectionwithDB(customerId, false);
        await processSingleMessage(conDB, event.Records[0]);

        // Close connection
        await rds.endConnection(conDB);
        conDB = null;

        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Token consumption data processed successfully",
                recordsProcessed: event.Records.length,
            }),
        };
    } catch (error) {
        console.error("Error in processTokenConsumption handler:", { error });

        // Cleanup connection if still open
        if (conDB) {
            try {
                await rds.endConnection(conDB);
            } catch (closeError) {
                console.error("Error closing DB connection:", closeError);
            }
        }

        // Throw error to keep messages in queue for retry
        throw error;
    }
};

/**
 * Process a single SQS message and save to database
 * @param {Object} conDB - Database connection object (reused for all messages)
 * @param {Object} record - SQS record object
 */
const processSingleMessage = async (conDB, record) => {
    try {
        // Parse message body from SQS
        const messageBody = JSON.parse(record.body);
        console.log("Processing token consumption message:", {
            messageId: record.messageId,
            llmConfigId: messageBody.llmConfigId,
            customerId: messageBody.customerId,
        });

        // Validate required fields
        if (!messageBody.llmConfigId || !messageBody.customerId || !messageBody.totalTokenCount) {
            throw new Error("Missing required fields in message body");
        }

        // Insert token consumption data using shared connection
        await saveTokenConsumptionToDB(conDB, messageBody);

        console.log(`Message ${record.messageId} processed successfully`);
    } catch (error) {
        console.error(`Error processing message ${record.messageId}:`, { error, messageBody: record.body });
        // Re-throw error to trigger retry for this batch
        throw error;
    }
};

/**
 * Save token consumption data to database
 * @param {Object} conDB - Database connection object
 * @param {Object} tokenData - Token consumption data from SQS message
 */
const saveTokenConsumptionToDB = async (conDB, tokenData) => {
    try {
        const getQuery = `select * from LLMTokenConsumption where customerId = "${tokenData.customerId}" and apiKey = "${tokenData.apiKey}" and monthYear = "${tokenData.monthYear}" and OmniManaged = "${tokenData.OmniManaged}"`;
        const existingRecord = await rds.getRecordFromRDS(conDB, getQuery, []);
        if (!existingRecord?.length) {
            // Insert new record
            const query = `
              INSERT INTO LLMTokenConsumption
              (llmConfigId, customerId, promptTokenCount, candidatesTokenCount, totalTokenCount, OmniManaged, createdAt, monthYear, apiKey)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            const fields = [
                tokenData.llmConfigId,
                tokenData.customerId,
                tokenData.promptTokenCount || 0,
                tokenData.candidatesTokenCount || 0,
                tokenData.totalTokenCount,
                tokenData.OmniManaged || false,
                tokenData.timestamp || new Date().toISOString(),
                tokenData.monthYear,
                tokenData.apiKey,
            ];

            const result = await rds.getRecordFromRDS(conDB, query, fields);

            if (result.affectedRows > 0) {
                console.log("Token consumption saved:", {
                    llmConfigId: tokenData.llmConfigId,
                    totalTokens: tokenData.totalTokenCount,
                });
            } else {
                throw new Error("Failed to insert token consumption - no rows affected");
            }
            return;
        }
        // Update existing record
        const updateQuery = `
          UPDATE LLMTokenConsumption
          SET promptTokenCount = promptTokenCount + ?,
              candidatesTokenCount = candidatesTokenCount + ?,
              totalTokenCount = totalTokenCount + ?,
              updatedAt = ?
           where customerId = "${tokenData.customerId}" and apiKey = "${tokenData.apiKey}" and monthYear = "${tokenData.monthYear}" and OmniManaged = "${tokenData.OmniManaged}"
        `;
        const fields = [
            tokenData.promptTokenCount || 0,
            tokenData.candidatesTokenCount || 0,
            tokenData.totalTokenCount || 0,
            new Date().toISOString(),
        ];
        const result = await rds.getRecordFromRDS(conDB, updateQuery, fields);
        if (result.affectedRows > 0) {
            console.log("Token consumption updated:", {
                llmConfigId: tokenData.llmConfigId,
                totalTokens: tokenData.totalTokenCount,
            });
        } else {
            throw new Error("Failed to update token consumption - no rows affected");
        }
    } catch (error) {
        console.error("Error saving token consumption to database:", { error, tokenData });
        throw error;
    }
};
