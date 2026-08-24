const { S3Client, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  console.log("Query Params", event.queryStringParameters);
  try {
    // Joi schema for query params
    const schema = Joi.object().keys({
      key: Joi.string().required(),
    });
    const { error } = schema.validate(event.queryStringParameters);
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or headers provided.",
        error.details
      );
    }
    await deleteImage(event.queryStringParameters.key);
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Agent avatar removed successfully!"
    );
  } catch (error) {
    console.log("Error to remove agent avatar", { error, event: event.queryStringParameters });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.SERVER_ERROR_500,
      "Internal Server Error.",
      error
    );
  }
};
// Delete image from S3 bucket
const deleteImage = async (key) => {
  try {
    const client = new S3Client();
    const params = {
      Bucket: process.env.uploadBucket,
      Key: key,
    };
    const command = new DeleteObjectCommand(params);
    await client.send(command);
  } catch (error) {
    console.log("Error while deleting image from s3:", { error, key });
    throw error;
  }
};