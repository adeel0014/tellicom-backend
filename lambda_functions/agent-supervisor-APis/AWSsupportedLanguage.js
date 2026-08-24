const S3 = require("@aws-sdk/client-s3");
const s3Client = new S3.S3Client();

exports.handler = async (event, context, callback) => {
  const res = {};
  try {
    const command = new S3.GetObjectCommand({
      Bucket: process.env.bucket,
      Key: process.env.key
    });
    const s3Reponse = await s3Client.send(command);
    let result = await streamToBuffer(s3Reponse.Body);
    result = result.toString("utf-8");
    result = JSON.parse(result);
    res.status = 200;
    res.body = result.awsSupportedLanguages;
    callback(null, res);
  }
  catch (err) {
    console.log("Error occurred while getting object", {err});
    res.status = 500;
    res.body = err.toString();
    callback(null, res);
  }
};
async function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    let buffers = [];
    stream.on("error", reject);
    stream.on("data", (data) => buffers.push(data));
    stream.on("end", () => resolve(Buffer.concat(buffers)));
  });
}
