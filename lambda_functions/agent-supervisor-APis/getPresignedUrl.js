const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { S3Client, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const client =  new S3Client();
const URL_EXPIRATION_SECONDS = 604800;

const getEmailPresignedUrl = async (event) => {
    try {
        const userId = event?.headers?.userid;
        const customerId = rds.decrypt(userId);
        let key = event.queryStringParameters.key;
        const conversationId = event.queryStringParameters.conversationId;
        let S3BucketName = process.env.EmailBucket;
        
        let finalKey;
        if (conversationId) {
            // Try first key: ${customerId}/${conversationId}/${key}
            const firstKey = `${customerId}/${conversationId}/${key.trim()}`;
            
            try {
                const headCommand = new HeadObjectCommand({
                    Bucket: S3BucketName,
                    Key: firstKey
                });
                await client.send(headCommand);
                finalKey = firstKey;
            } catch (headError) {
                console.log("First key not found, trying legacy key: ", key.trim());
                
                // Try second key: key (legacy behavior)
                try {
                    const legacyHeadCommand = new HeadObjectCommand({
                        Bucket: S3BucketName,
                        Key: key.trim()
                    });
                    await client.send(legacyHeadCommand);
                    finalKey = key.trim();
                } catch (legacyError) {
                    console.log("Neither key found");
                    const error = new Error("Object not found");
                    error.statusCode = 404;
                    throw error;
                }
            }
        } else {
            finalKey = key.trim();
        }
        
        const params = {
            Bucket: S3BucketName,
            Key: finalKey
        };
        const command = new GetObjectCommand(params);
        return await getSignedUrl(client, command, { expiresIn: URL_EXPIRATION_SECONDS });
    } catch (error) {
        console.error("Error in getEmailPresignedUrl:", error);
        throw error;
    }
};

const getChatPresignedUrl = async (event) => {
    try {
        let key = event.queryStringParameters.key;
        const chatId = event.queryStringParameters.chatId;
        let S3BucketName = process.env.omniChatBucket;
        
        if (!chatId) {
            throw new Error('chatId is required for internal chat attachments');
        }
        
        const finalKey = `Omni-Chat/${chatId}/${key}`;
        
        const params = {
            Bucket: S3BucketName,
            Key: finalKey
        };
        const command = new GetObjectCommand(params);
        return await getSignedUrl(client, command, { expiresIn: URL_EXPIRATION_SECONDS });
    } catch (error) {
        console.error("Error in getChatPresignedUrl:", error);
        throw error;
    }
};

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log({ event });
    let response = rds.response;

    try {
        const attachmentType = event.queryStringParameters?.attachmentType || '';
        let getURL;
        
        if (attachmentType === 'internal-chat') {
            getURL = await getChatPresignedUrl(event);
        } else {
            getURL = await getEmailPresignedUrl(event);
        }
        
        response.statusCode = 200;
        response.body = JSON.stringify(getURL);
        callback(null, response);
    } catch (error) {
        console.log({ error });
        if (error.code == 'MissingRequiredParameter') {
            response.statusCode = 400;
        } else {
            response.statusCode = error.statusCode ? error.statusCode : 500;
        }
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};
