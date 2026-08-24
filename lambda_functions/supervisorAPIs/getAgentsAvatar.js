const rds = require('rds');
const Joi = require("rds/node_modules/joi");
const { S3Client, ListObjectsV2Command, GetObjectCommand } = require("@aws-sdk/client-s3");

const s3Client = new S3Client();

exports.handler = async (event, context, callback) => {
  console.log("Headers:", event.headers, "Body:",event.body);
  const schema = Joi.object({
    agentIds: Joi.array().items(Joi.string().required()).min(1).max(50)
  });
  const data = JSON.parse(event.body);
  console.log("Agent Ids:::", data);

  const { error, value } = schema.validate({ ...data });
  if (error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
  }

  const response = rds.response;

  try {
    const base64Images = await Promise.all(
      value.agentIds.map((agentId) => getImageFromS3(agentId))
    );

    response.statusCode = 200;
    response.body = JSON.stringify(base64Images);
    callback(null, response);
  } catch (err) {
    console.error('Error to get images from s3', err);
    response.statusCode = err.statusCode || 500;
    response.body = JSON.stringify("An unexpected error occurred");
    callback(null, response);
  }
};

const getImageFromS3 = async (agentId) => {
  try {
    // List objects in S3 bucket
    const listParams = {
      Bucket: process.env.bucketName,
      Prefix: `${agentId}`,
      MaxKeys: 1 // Limit the number of results to 1 because agents only have 1 avatar
    };
    console.log("Finding avatar of agent: ", agentId);
    const objList = await s3Client.send(new ListObjectsV2Command(listParams));
    if (!objList?.Contents?.length) {
      console.log(`No object found for agentId: ${agentId}`);
      return { agentId, imageBase64: null };
    }

    // Get image from S3
    const imageKey = objList.Contents[0].Key;
    const imageParams = {
      Bucket: process.env.bucketName,
      Key: imageKey,
    };
    console.log("Avatar found, getting from s3. Key: ", imageKey);

    try {
      const imgResp = await s3Client.send(new GetObjectCommand(imageParams));
      if(!imgResp){
        console.error("Image not found in S3",imgResp);
        return { agentId, imageBase64: null };
      }
      if (!imgResp.ContentType) {
        console.error("Content-Type is missing from S3 response");
        return { agentId, imageBase64: null };
      }

      const buffer = await streamToBuffer(imgResp.Body);
      const imageBuffer = buffer.toString("base64");

      return {
        agentId,
        imageBase64: `data:${imgResp.ContentType};base64,${imageBuffer}`,
      };
    } catch (getObjectError) {
      if (getObjectError.Code === "NoSuchKey") {
        console.log(`No image found for agentId: ${agentId}`);
        return { agentId, imageBase64: null };
      }
      console.error(`Error fetching image from S3 for agentId: ${agentId}`, getObjectError);
      return getObjectError;
    }
  } catch (error) {
    console.error(`Unexpected error fetching objects from S3 for agentId: ${agentId}`, error);
    return error;
  }
};


const streamToBuffer = async (stream) => {
  return new Promise((resolve, reject) => {
    const buffers = [];
    stream.on("error", reject);
    stream.on("data", (data) => buffers.push(data));
    stream.on("end", () => resolve(Buffer.concat(buffers)));
  });
};
