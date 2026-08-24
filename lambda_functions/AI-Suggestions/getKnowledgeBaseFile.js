const { S3Client, ListObjectsV2Command, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const jwt = require("rds/node_modules/jsonwebtoken");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");
 
exports.handler = async (event, context, callback) => {
  const response = rds.response;
  try {
    const requestBody = JSON.parse(event.body || '{}');
    
    const schema = Joi.object({
      key: Joi.string().optional()
    }).unknown(true);

    const { error } = schema.validate(requestBody);
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload provided.",
        error.details
      );
    }
    
    const key = requestBody?.key || null; // Optional: specific file key
    const authClaims = event.requestContext.authorizer.claims;
    const userName = authClaims['cognito:username'];
    const userId = authClaims['custom:UserId'];
    
    if (!userId || !userName) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Missing userId or username in token"
      );
    }
    
    const decryptedUserId = rds.decrypt(userId);
 
    const client = new S3Client();
 
    // If specific key requested, get that file
    if (key) {
      // Get file record from database to find exact S3 key using pattern matching
      const conDB = await rds.createConnectionwithDB(userId, true);
      const fileQuery = `SELECT Url FROM KnowledgeBaseFiles WHERE CustomerId = ? AND Name LIKE ? LIMIT 1`;
      const fileRecord = await rds.getRecordFromRDS(conDB, fileQuery, [decryptedUserId, `%-${key}`]);
      await rds.endConnection(conDB);
      
      if (!fileRecord || fileRecord.length === 0) {
        return rds.apiErrorResponse(
          callback,
          rds.apiResponseTypes.ERRORS,
          rds.apiResponseCodes.NOT_FOUND_404,
          "File not found or not owned by user"
        );
      }
      
      // Extract S3 key from URL (knowledge-base/{userId}/{timestamp}-{filename})
      const fileUrl = fileRecord[0].Url;
      const objectKey = fileUrl.split('.amazonaws.com/')[1];
      console.log("Target S3 object for download:", objectKey);
     
      const getCommand = new GetObjectCommand({
        Bucket: process.env.knowledgeBaseS3BucketName,
        Key: objectKey,
      });
 
      // Generate signed URL for secure access
      const signedUrl = await getSignedUrl(client, getCommand, { expiresIn: 3600 });
      response.statusCode = 200;
      response.body = JSON.stringify({
        message: "File retrieved successfully",
        file: {
            key,
            signedUrl,
            expiresIn: 3600
        }
      });
      return callback(null, response);
    }
 
    // Get files from database
    const conDB = await rds.createConnectionwithDB(userId, true);
    const dbQuery = `SELECT Id, Name, MimeType, FileSize, CreatedAt FROM KnowledgeBaseFiles WHERE CustomerId = ?`;
    const dbFiles = await rds.getRecordFromRDS(conDB, dbQuery, [decryptedUserId]);
    await rds.endConnection(conDB);

    const files = dbFiles.map(dbFile => {
      // Remove timestamp prefix from filename (format: timestamp-filename)
      const originalFilename = dbFile.Name.replace(/^\d+-/, '');
      return {
        id: dbFile.Id,
        key: originalFilename,
        size: dbFile.FileSize,
        mimeType: dbFile.MimeType,
        createdAt: dbFile.CreatedAt
      };
    });
    
    // Calculate total size of all files
    const totalSize = dbFiles.reduce((sum, dbFile) => sum + (dbFile.FileSize || 0), 0);
    
    console.log(`Files retrieved: ${files.length}, Total size: ${totalSize} bytes`);
    
    response.statusCode = 200;
    response.body = JSON.stringify({
        message: "Files retrieved successfully",
        files,
        count: files.length,
        totalSize
      });
      callback(null, response);
  } catch (error) {
    console.error("Error retrieving files:", error);
    response.statusCode = 500;
    response.body = JSON.stringify({
      message: "Internal Server Error",
      error: error.message,
    });
    callback(null, response);
  }
};
 