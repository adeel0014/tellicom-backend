const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const Joi = require("rds/node_modules/joi");
const rds = require("rds");
const sqs = new SQSClient();
let modelName;


exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  modelName = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  console.log("file upload event: ", { event });

  let response = rds.response;
  try {
    // Parse and validate request body using JOI
    const requestBody = JSON.parse(event.body || '{}');
    console.log("requestBody: ", requestBody);

    const schema = Joi.object({
      key: Joi.string().required(),
      type: Joi.string().required(),
      size: Joi.string().optional(),
      eventType: Joi.string().optional(),
      module: Joi.string().optional(),
      subModule: Joi.string().optional(),
      reason: Joi.string().optional(),
      configName: Joi.string().optional()
    });

    const { error } = schema.validate(requestBody);
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload",
        error.details
      );
    }

    const { key, type, size, eventType, module, subModule, reason, configName } = requestBody;
    const authClaims = event.requestContext.authorizer.claims;
    const userName = authClaims['cognito:username'];
    const userId = authClaims['custom:UserId'];

    if (!userId || !userName) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNAUTHORIZED_401,
        "Missing user credentials"
      );
    }

    const result = await generatePresignedUrl(key, type, size, userId, userName, { eventType, module, subModule, reason, configName });
    response.statusCode = 200;
    response.body = JSON.stringify(result);
    callback(null, response);
  }
  catch (error) {
    console.error("Knowledge base upload error:", error);
    response.statusCode = 500;
    response.body = JSON.stringify({ error: error.message });
    callback(null, response);
  }
};

const ALLOWED_TYPES = {
  txt: "text/plain",
  csv: "text/csv",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const generatePresignedUrl = async (key, type, size, userId, userName, auditFields = {}) => {
  const ext = key.split(".").pop().toLowerCase();

  if (!ALLOWED_TYPES[ext]) {
    throw new Error(`File type '.${ext}' is not allowed. Allowed types: .txt, .csv, .pdf, .docx`);
  }

  const client = new S3Client({ region: process.env.AWS_REGION });
  const decryptUserId = rds.decrypt(userId);
  const timestamp = Date.now();
  const timestampedFilename = `${timestamp}-${key}`;
  const s3Key = `knowledge-base/${decryptUserId}/${timestampedFilename}`;

  const command = new PutObjectCommand({
    Bucket: process.env.knowledgeBaseS3BucketName,
    Key: s3Key
  });

  const uploadURL = await getSignedUrl(client, command, {
    expiresIn: 300
  });
  const fileURL = `https://${process.env.knowledgeBaseS3BucketName}.s3.amazonaws.com/${s3Key}`;

  const query = `INSERT INTO KnowledgeBaseFiles (Username, CustomerId, Name, Url, MimeType, FileSize) VALUES (?, ?, ?, ?, ?, ?)`;

  const conDB = await rds.createConnectionwithDB(userId, true);
  await rds.getRecordFromRDS(conDB, query, [userName, decryptUserId, timestampedFilename, fileURL, type, size || null]);
  await rds.endConnection(conDB);

  // Send audit log to SQS only if audit fields are provided
  if (auditFields.eventType && auditFields.module) {
    const auditMessage = {
      UserId: userId,
      DateCreated: new Date().toISOString(),
      Name: auditFields.configName,
      CreatedBy: userName,
      EventType: auditFields.eventType,
      Module: auditFields.module,
      SubModule: auditFields.subModule,
      Reason: auditFields.reason
    };
    
    const messageId = `${auditFields.module}_${auditFields.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${auditFields.module}_${auditFields.subModule}`,
      MessageDeduplicationId: messageId
    };
    
    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
      // Don't fail the main operation if audit logging fails
    }
  }

  return {
    presignUrl: uploadURL,
    message: "Presigned URL generated successfully. Use this URL to upload your file."
  };
};