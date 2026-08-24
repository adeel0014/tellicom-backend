const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  try {
    let s3Client;

    const getTokenData = await rds.getTokenForCrossRoleAccount(
      UserId,
      undefined,
      1200
    );
    console.log({ getTokenData });
    const { stsResp, SecretData } = getTokenData;
    if (stsResp) {

      s3Client = new S3Client({
        region: getTokenData.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken
        }
      });
    } else {
      s3Client = new S3Client();
    }

    let S3BucketName = SecretData.S3BucketName;

    console.log("E", event);
    let key = event["key"];
    const params = {
      Bucket: S3BucketName,
      Key: key,
    };
    const command = new GetObjectCommand(params);
    const getURL = await getSignedUrl(s3Client, command);
    callback(null, {
      URL: getURL,
    });
  } catch (error) {
    console.log("Error while getting signedURL:", { error, UserId });
    callback(null, {
      statusCode: error.statusCode ? error.statusCode : 500,
      body: JSON.stringify({
        message: "Error while getting signed URL",
        error: error.message || error,
      }),
    });
  }
};
