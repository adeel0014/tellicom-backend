const rds = require("rds");
const jwt = require("rds/node_modules/jsonwebtoken");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    let conDB;
    try {
        const UserId =  event.headers.userid;
        const token = event.headers.bearer;
        
        const decoded = jwt.decode(token);
        const userId = decoded.agentId;
        const data = JSON.parse(event.body);

        const schema = Joi.object({
            contactId: Joi.string().required(),
            feedbackType: Joi.string().valid('very_helpful', 'somewhat_helpful', 'not_helpful', 'no_context_displayed').required(),
            channel: Joi.string().valid('chat', 'voice').required(),
            queueId: Joi.string().required()
        });

        const { error, value } = schema.validate(data);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload provided.",
                error.details
            );
        }

        const { contactId, feedbackType, channel, queueId } = value;

        conDB = await rds.createConnectionwithDB(UserId, true);

        // Check if record exists
        const checkSQL = `SELECT id FROM AIContextFeedback WHERE contactId = ? AND userId = ?`;
        const existingRecord = await rds.getRecordFromRDS(conDB, checkSQL, [contactId, userId]);

        if (existingRecord.length > 0) {
            // Update existing record
            const updateSQL = `
                UPDATE AIContextFeedback 
                SET feedbackType = ?, channel = ?, queueId = ?, createdAt = CURRENT_TIMESTAMP
                WHERE contactId = ? AND userId = ?
            `;
            await rds.getRecordFromRDS(conDB, updateSQL, [feedbackType, channel, queueId, contactId, userId]);
        } else {
            // Insert new record
            const insertSQL = `
                INSERT INTO AIContextFeedback (contactId, feedbackType, userId, channel, queueId)
                VALUES (?, ?, ?, ?, ?)
            `;
            await rds.getRecordFromRDS(conDB, insertSQL, [contactId, feedbackType, userId, channel, queueId]);
        }
        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "AI Context Feedback saved successfully."
        );

    } catch (error) {
        if (conDB) await rds.endConnection(conDB);
        console.error("Error in saveAIContextFeedback lambda:", { error, event });
        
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