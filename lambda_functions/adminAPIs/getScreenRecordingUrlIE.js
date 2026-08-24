const rds = require('rds');
const Joi = require("rds/node_modules/joi");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const URL_EXPIRATION_SECONDS = 1800;

exports.handler = async (event, context, callback) => {
  console.log("Event:", { params: event.queryStringParameters, headers: event.headers });
  try {
    const schema = Joi.object().keys({
      userid: Joi.string().required(),
      contactId: Joi.string().required(),
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    const [screenRecordingPath, s3Client] = await Promise.all([
      fetchScreenRecordingPath(value),
      createS3Client(value.userid),
    ]);
    if (!screenRecordingPath) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, 404, "No screen recording found.");
    }
    const signedUrl = await generatePreSignedURL(screenRecordingPath, s3Client);
    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Screen recording URL fetched successfully.", signedUrl);
  } catch (error) {
    console.error("Error processing request:", error);
    if(error.message === "Invalid_Contact_Id"){
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, error.message);
    }
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
  }
};

const generatePreSignedURL = async (screenRecordingPath, s3Client) => {
  try {
    const [bucketName, ...keyParts] = screenRecordingPath.split('/');
    const key = keyParts.join('/');

    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    });
    // Pre signed URL expiraton time is 30 minutes
    return await getSignedUrl(s3Client, command, { expiresIn: URL_EXPIRATION_SECONDS });
  } catch (error) {
    console.error("Error generating pre-signed URL:", error);
    throw error;
  }
};

const fetchScreenRecordingPath = async (value) => {
  let connection;
  try {
    const query = `SELECT ScreenRecordingPath FROM Reporting_Call_Detail WHERE ContactId = ?`;
    connection = await rds.createConnectionwithDB(value.userid, true);
    const result = await rds.getRecordFromRDS(connection, query, [value.contactId]);
    console.log("Screen Recording Path:", result);
    if(!result.length){
      throw new Error("Invalid_Contact_Id");
    }
    await rds.endConnection(connection);
    if (result?.[0]?.ScreenRecordingPath) {
      return result[0].ScreenRecordingPath;
    }
    return null;
  } catch (error) {
    if (connection) {
      await rds.endConnection(connection);
    }
    console.error("Error fetching screen recording path:", error.message);
    throw error;
  }
};

const createS3Client = async (userId) => {
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);

    if (stsResponse?.stsResp) {
      const { stsResp, Region } = stsResponse;
      return new S3Client({
        region: Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    }
    console.warn("No cross-account role found; using default region.");
    return new S3Client({ region: stsResponse?.Region });
  } catch (error) {
    console.error("Error creating S3 client:", error);
    throw error;
  }
};