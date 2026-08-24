const { S3Client, PutObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;

// Shared S3 client instance for performance optimization
const s3Client = new S3Client();
const PRESIGNED_URL_EXPIRY = 300; // 5 minutes

exports.handler = async (event, context, callback) => {
    try {
        // Validate environment variables
        if (!process.env.s3bucketname) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
                "S3-Bucket name is not set. Please contact support."
            );
        }

        const schema = Joi.object({
            itemType: Joi.string().valid("RELEASE", "FEATURE").required(),
            customerId: Joi.string().default("ALL_CUSTOMERS").optional(),
            agentId: Joi.string().default("ALL_AGENTS").optional(),
            feedbackType: Joi.string().default("ALL_FEEDBACK_TYPES").optional(),
            version: Joi.string().default("ALL_VERSIONS").optional()
        }).unknown(true);

        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate(requestBody);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }
        
        const feedbackData = await fetchFeedbackData(value);
        const csv = convertToCsv(feedbackData);
        const fileName = `user-feedback-${Date.now()}.csv`;
        await uploadToS3(fileName, csv);
        const presignedUrl = await generatePresignedUrl(fileName);
        
        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Report generated successfully",
            {
                downloadUrl: presignedUrl,
                fileName: fileName
            }
        );
        
    } catch (error) {
        console.error("Error in downloadUserFeedbackReport lambda:", { error, event });
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

/**
 * Fetches user feedback data for report generation
 */
async function fetchFeedbackData(filters) {
    try {
        
        const dataFilters = buildFeedbackFilters(filters, 'uf');
        const sql = `SELECT uf.UserId, uf.ReleaseVersion, uf.FeedbackScore, uf.UserComments, uf.CustomerId, uf.AgentName, 
        uf.ReleaseId, uf.ReleaseItemId, uf.TargetType, uf.CreatedAt, ri.title as ReleaseItemTitle 
        FROM UserAccounts.UserFeedback uf
        LEFT JOIN UserAccounts.release_items ri ON uf.ReleaseItemId = ri.id
        WHERE ${dataFilters.whereClause}
        ORDER BY uf.CreatedAt DESC`;
        
        const conDB = await rds.createConnectionwithDB('omningage', false);
        const feedbackData = await rds.getRecordFromRDS(conDB, sql, dataFilters.values);
        await rds.endConnection(conDB);
        return feedbackData;
    } catch (error) {
        console.log("Error while fetching feedback data:", { error, filters });
        throw error;
    }
}

function convertToCsv(data) {
    if (!Array.isArray(data)) throw new Error("Invalid data format for CSV conversion");
    
    const csvFields = [
        "UserId",
        "ReleaseVersion", 
        "FeedbackScore",
        "UserComments",
        "CustomerId",
        "AgentName",
        "ReleaseId",
        "ReleaseItemId",
        "ReleaseItemTitle",
        "TargetType",
        "CreatedAt"
    ];
    
    if (!data.length) {
        return csvFields.join(',');
    }
    
    try {
        const parser = new JsonToCsvParser({ fields: csvFields });
        return parser.parse(data);
    } catch (error) {
        console.error("CSV Conversion Error:", error);
        throw new Error(`CSV conversion failed: ${error.message}`);
    }
}

async function uploadToS3(fileName, csvData) {
    try {
        const command = new PutObjectCommand({
            Bucket: process.env.s3bucketname,
            Key: `feedback-files/${fileName}`,
            Body: csvData,
            ContentType: 'text/csv'
        });
        
        return await s3Client.send(command);
    } catch (error) {
        console.error("S3 Upload Error:", error);
        throw error;
    }
}

async function generatePresignedUrl(fileName) {
    try {
        const command = new GetObjectCommand({
            Bucket: process.env.s3bucketname,
            Key: `feedback-files/${fileName}`
        });
        
        return await getSignedUrl(s3Client, command, { expiresIn: PRESIGNED_URL_EXPIRY });
    } catch (error) {
        console.error("Presigned URL Generation Error:", error);
        throw error;
    }
}

/**
 * Builds WHERE clause and parameter array for feedback queries
 */
function buildFeedbackFilters(filters, tableAlias = '') {
    try {
        const conditions = [];
        const values = [];
        const prefix = tableAlias ? `${tableAlias}.` : '';

        // Filter by itemType (required field)
        if (filters.itemType === "RELEASE") {
            conditions.push(`${prefix}TargetType = ?`);
            values.push('release');
        } else if (filters.itemType === "FEATURE") {
            conditions.push(`(${prefix}TargetType != ? OR ${prefix}TargetType IS NOT NULL)`);
            values.push('release');
        }

        // Optional filters - skip if empty string or default "ALL_*" values
        if (filters.customerId && filters.customerId !== "" && filters.customerId !== "ALL_CUSTOMERS") {
            conditions.push(`${prefix}CustomerId = ?`);
            values.push(filters.customerId);
        }

        if (filters.agentId && filters.agentId !== "" && filters.agentId !== "ALL_AGENTS") {
            conditions.push(`${prefix}UserId = ?`);
            values.push(filters.agentId);
        }

        if (filters.feedbackType && filters.feedbackType !== "" && filters.feedbackType !== "ALL_FEEDBACK_TYPES") {
            conditions.push(`${prefix}FeedbackScore = ?`);
            values.push(filters.feedbackType);
        }

        if (filters.version && filters.version !== "" && filters.version !== "ALL_VERSIONS") {
            conditions.push(`${prefix}ReleaseVersion = ?`);
            values.push(filters.version);
        }

        const whereClause = conditions.length > 0
            ? conditions.join(' AND ')
            : '1=1';

        return { whereClause, values };
    } catch (error) {
        console.log("Error while building feedback filters:", { error, filters, tableAlias });
        throw error;
    }
}