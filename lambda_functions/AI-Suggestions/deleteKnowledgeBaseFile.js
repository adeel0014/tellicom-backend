const { S3Client, DeleteObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const jwt = require("rds/node_modules/jsonwebtoken");
const rds = require("rds");
const rds_response = rds.response;
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");

const s3 = new S3Client({ region: process.env.AWS_REGION });
const ALLOWED_TYPES = ["txt", "csv", "pdf", "docx"];

exports.handler = async (event) => {
    console.log("Delete event:", event);

    try {
        const requestBody = JSON.parse(event.body || "{}");
        const { id, EventType, Module, SubModule, Reason, configName } = requestBody;
        const token = event.headers.Authorization || event.headers.authorization;

        if (!token) return response(401, { message: "Missing authorization token" }, rds_response);
        if (!id) return response(400, { message: "Missing 'id' in request body" }, rds_response);

        // Decode JWT (use Cognito authorizer or jwt.verify in prod)
        const decoded = jwt.decode(token.replace("Bearer ", ""));
        const encryptedUserId = decoded["custom:UserId"];
        if (!encryptedUserId) return response(400, { message: "Missing userId in token" }, rds_response);

        const userId = rds.decrypt(encryptedUserId);

        // Get file record from database using ID
        let conDB = await rds.createConnectionwithDB(encryptedUserId, true);
        const checkQuery = `SELECT Url, Name FROM KnowledgeBaseFiles WHERE Id = ? AND CustomerId = ?`;
        const fileRecord = await rds.getRecordFromRDS(conDB, checkQuery, [id, userId]);

        if (!fileRecord || fileRecord.length === 0) {
            await rds.endConnection(conDB);
            return response(404, { message: "File not found in database or not owned by user" }, rds_response);
        }

        // Extract S3 key from URL (knowledge-base/{userId}/{timestamp}-{filename})
        const fileUrl = fileRecord[0].Url;
        const timestampedFilename = fileRecord[0].Name;
        const objectKey = fileUrl.split(".amazonaws.com/")[1];
        console.log("Target S3 object:", objectKey);
        console.log("Timestamped filename:", timestampedFilename);

        // Delete file from S3 first
        try {
            await s3.send(
                new DeleteObjectCommand({
                    Bucket: process.env.knowledgeBaseS3BucketName,
                    Key: objectKey,
                })
            );
            console.log("File deleted from S3");
        } catch (s3Error) {
            console.error("S3 delete error:", s3Error);
            // Continue with DB deletion even if S3 fails
        }

        // Delete metadata from database using ID
        const deleteQuery = `DELETE FROM KnowledgeBaseFiles WHERE Id = ? AND CustomerId = ?`;
        await rds.getRecordFromRDS(conDB, deleteQuery, [id, userId]);
        console.log("File metadata deleted from DB");

        // Send audit log to SQS if audit fields are provided
        if (EventType && Module) {
            const auditMessage = {
                UserId: encryptedUserId,
                DateCreated: new Date().toISOString(),
                Name: configName,
                CreatedBy: decoded["cognito:username"] || "system",
                EventType: EventType,
                Module: Module,
                SubModule: SubModule,
                Reason: Reason
            };
            
            const messageId = `${Module}_${SubModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            
            const auditParams = {
                MessageBody: JSON.stringify(auditMessage),
                QueueUrl: process.env.queueUrl,
                MessageGroupId: `${Module}_${SubModule}`,
                MessageDeduplicationId: messageId
            };
            
            try {
                const auditSqs = new SQSClient();
                const auditCommand = new SendMessageCommand(auditParams);
                await auditSqs.send(auditCommand);
                console.log("Audit log sent to SQS");
            } catch (sqsError) {
                console.error("Audit SQS send error:", sqsError);
                // Don't fail the main operation if audit logging fails
            }
        }

        await rds.endConnection(conDB);
        console.log("DB connection closed");

        const llmConfig = await getLLMConfig(userId);
        await sendToSQS(
            `s3://${process.env.knowledgeBaseS3BucketName}/${objectKey}`,
            llmConfig.geminiFileStoreName,
            llmConfig.ApiKey
        );
        console.log("Sent delete request to SQS for Gemini File Store");

        return response(
            200,
            {
                message: "File deleted successfully from S3 and database",
                id,
                path: objectKey,
            },
            rds_response
        );
    } catch (err) {
        console.error("Error deleting file:", err);
        return response(500, { message: "Internal Server Error", error: err.message });
    }
};

function response(status, message, response) {
    response.statusCode = status;
    response.body = typeof message === "string" ? JSON.stringify({ message }) : JSON.stringify(message);
    return response;
}
async function getLLMConfig(userId) {
    try {
        let dbConnection = await rds.createConnectionwithDB("omningage", false);
        const query = `SELECT id, AWSCustomerID, ApiKey, OmniManaged, geminiFileStoreName FROM LLMConfiguration
                                WHERE AWSCustomerID = ? AND Status = 'active'`;
        const result = await rds.getRecordFromRDS(dbConnection, query, [userId]);
        console.log("Fetched LLM configuration from database:", result);
        await rds.endConnection(dbConnection);
        dbConnection = null;
        return result[0] || null;
    } catch (error) {
        console.error("Failed to fetch LLM configuration:", error);
        throw error;
    }
}
async function sendToSQS(s3Url, fileStore, apiKey) {
    const sqs = new SQSClient();
    const sqsUrl = process.env.deleteFromGeminiStore;
    if (!sqsUrl) {
        throw new Error("deleteFileFromGeminiSQSURL environment variable not set");
    }

    const messageBody = JSON.stringify({
        s3Url,
        filestoreId: fileStore,
        apiKey,
    });

    const command = new SendMessageCommand({
        QueueUrl: sqsUrl,
        MessageBody: messageBody,
    });

    const result = await sqs.send(command);
    console.log(`SQS MessageId: ${result.MessageId}`);
    return result;
}
