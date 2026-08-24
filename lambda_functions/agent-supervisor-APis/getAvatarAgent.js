const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Query Params", event.queryStringParameters);
  const response = rds.response;
  try {
    if (!event?.queryStringParameters?.key) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", 'Image key is missing from query params.');
    }
    const key = event.queryStringParameters.key;
    const imageData = await getImageFromS3(key);
    response.statusCode = 200;
    response.body = JSON.stringify({ image: imageData });
    callback(null, response);
  } catch (err) {
    console.log("Error to get agent avatar", err);
    response.statusCode = err.statusCode ? err.statusCode : 500;
    response.body = JSON.stringify(err.message || "An unexpected error occurred");
    callback(null, response);
  }
};

const getImageFromS3 = async (key) => {
  try {
    const client = new S3Client();
    const params = {
      Bucket: process.env.uploadBucket,
      Key: key
    };
    const command = new GetObjectCommand(params);
    const s3Resp = await client.send(command);

    // Retrieve the Content-Type header
    const contentType = s3Resp.ContentType;
    if (!contentType) {
      console.log("Content-Type is missing from S3 response");
      throw new Error("Content-Type is missing from S3 response");
    }

    // Read the image stream and convert to base64
    const buff = await streamToBuffer(s3Resp.Body);
    const imageBuffer = Buffer.from(buff).toString("base64");
    return `data:${contentType};base64,${imageBuffer}`;
  } catch (error) {
    console.log("Error to get/convert image from s3:", error);
    if (error.Code === "NoSuchKey") {
      error.statusCode = 404;
      error.message = "No Image Found against provided Key!";
    }
    throw error;
  }
};

const streamToBuffer = async (stream) => {
  return new Promise((resolve, reject) => {
    const buffers = [];
    stream.on("error", reject);
    stream.on("data", (data) => buffers.push(data));
    // eslint-disable-next-line no-undef
    stream.on("end", () => resolve(Buffer.concat(buffers)));
  });
};
