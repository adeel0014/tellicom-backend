const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const client =  new S3Client();
const URL_EXPIRATION_SECONDS = 604800;

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log({
        event
    });
    let params;
    let getURL;
    let S3BucketName = process.env.EmailBucket;
    let response = rds.response;

    let con = await rds.createConnectionwithDB('omningage', false);

    try {
        console.log("E", event);
        let key = event.queryStringParameters.key;
        params = {
            Bucket: S3BucketName,
            Key: key.trim()
        };
        const command = new GetObjectCommand(params);
        getURL = await getSignedUrl(client, command, { expiresIn: URL_EXPIRATION_SECONDS });
        response.statusCode = 200;
    }
    catch (error) {
        console.log({
            error
        });
        if (error.code == 'MissingRequiredParameter') {
            response.statusCode = 400;
        }
        else {
            response.statusCode = error.statusCode ? error.statusCode : 500;
        }
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        await rds.endConnection(con);
        response.body = JSON.stringify(getURL);
        callback(null, response);
    }
};
