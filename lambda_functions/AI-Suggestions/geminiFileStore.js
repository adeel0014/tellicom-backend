const fs = require("fs").promises;
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
let genAi;
let GoogleGenAI;
let dbConnection = null;

async function downloadFromS3ToBuffer(s3Uri) {
    const s3Client = new S3Client();

    const match = s3Uri.match(/s3:\/\/([^/]+)\/(.+)/);
    if (!match) throw new Error("Invalid S3 URI");

    const [, bucket, key] = match;

    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    const response = await s3Client.send(command);

    // Convert stream to buffer
    const chunks = [];
    for await (const chunk of response.Body) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

const createFileStore = async (userId, isOmniManaged) => {
    try {
        console.log({ genAi });
        const store = await genAi.fileSearchStores.create({
            config: { displayName: userId },
        });
        const res = { data: store };

        console.log("Created:", res.data);
        await saveGeminiFileStoreNameInDB(userId, res.data.name, isOmniManaged);
        return res.data.name;
    } catch (error) {
        console.log("Error creating file store:", error);
        throw error;
    }
};

const uploadFileToGeminiFileStore = async (s3Uri, userId, storeName, isOmniManaged) => {
    try {
        if (!storeName) {
            console.log("File store not found, creating new one...");
            storeName = await createFileStore(userId, isOmniManaged);
        }
        console.log({ genAi });

        console.log("Downloading from S3 to memory...");
        const fileBuffer = await downloadFromS3ToBuffer(s3Uri);
        console.log(`Downloaded ${fileBuffer.length} bytes`);
        const fileName = s3Uri.split("/").pop();
        console.log("Uploading to file search store...");
        // Write buffer to temp file in /tmp (Lambda's writable directory)
        const tempPath = `/tmp/${fileName}`;
        await fs.writeFile(tempPath, fileBuffer);

        const uploadResponse = await genAi.fileSearchStores.uploadToFileSearchStore({
            fileSearchStoreName: storeName,
            file: tempPath,
            config: {
                displayName: fileName,
                customMetadata: [{ key: "fileUri", stringValue: s3Uri }],
                chunkingConfig: {
                    whiteSpaceConfig: {
                        maxTokensPerChunk: 200,
                        maxOverlapTokens: 20,
                    },
                },
            },
        });

        await fs.unlink(tempPath);

        console.log("Upload response:", uploadResponse);

        return true;
    } catch (error) {
        console.log("Error uploading file to Gemini file store:", error);
        throw error;
    }
};

exports.handler = async (event, context) => {
    try {
        // Dynamically import ES Module
        if (!GoogleGenAI) {
            const genaiModule = await import("rds/node_modules/@google/genai/dist/node/index.mjs");
            GoogleGenAI = genaiModule.GoogleGenAI;
        }
        console.log("Event received:", JSON.stringify(event));

        // Parse SQS message
        const sqsRecord = event.Records[0];
        const messageBody = JSON.parse(sqsRecord.body);

        const { s3Url, customerId, filename } = messageBody;
        console.log(`Processing file: ${filename} for customer: ${customerId}`);

        if (!s3Url || !customerId) {
            console.error("Missing required fields in SQS message");
            throw new Error("Invalid message: s3Url and customerId are required");
        }

        // Check if the file has a .txt extension
        if (!filename.toLowerCase().endsWith(".txt")) {
            console.log(`Ignoring non-txt file: ${filename}`);
            return {
                statusCode: 200,
                body: JSON.stringify({ message: "File ignored - not a .txt file" }),
            };
        }

        dbConnection = await rds.createConnectionwithDB("omningage", false);

        const llmConfig = await getLLMConfig(customerId);

        if (!llmConfig) {
            console.error(`LLM configuration not found for customer: ${customerId}`);
            throw new Error("LLM configuration not found");
        }

        genAi = new GoogleGenAI({ apiKey: llmConfig.ApiKey });

        await uploadFileToGeminiFileStore(s3Url, customerId, llmConfig.geminiFileStoreName, llmConfig.OmniManaged);
        await rds.endConnection(dbConnection);
        dbConnection = null;

        console.log(`Successfully processed ${filename} for customer ${customerId}`);
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "File uploaded to Gemini File Store successfully" }),
        };
    } catch (error) {
        if (dbConnection) {
            await rds.endConnection(dbConnection);
            dbConnection = null;
        }
        console.error("Handler request error:", error);
        throw error; // Let SQS handle retries
    }
};

async function getLLMConfig(userId) {
    try {
        const query = `SELECT id, AWSCustomerID, ApiKey, OmniManaged, geminiFileStoreName FROM LLMConfiguration
                                WHERE AWSCustomerID = ? AND Status = 'active'`;
        const result = await rds.getRecordFromRDS(dbConnection, query, [userId]);
        console.log("Fetched LLM configuration from database:", result);
        return result[0] || null;
    } catch (error) {
        console.error("Failed to fetch LLM configuration:", error);
        throw error;
    }
}

async function saveGeminiFileStoreNameInDB(userId, storeName, isOmniManaged) {
    try {
        const query = `UPDATE LLMConfiguration SET geminiFileStoreName = ? WHERE AWSCustomerID = ? AND Status = 'active'`;
        const result = await rds.getRecordFromRDS(dbConnection, query, [storeName, userId]);
        console.log("Saved Gemini File Store name in DB:", result);
        const cacheKey = `llm_config_${userId}_isOmniManaged_${isOmniManaged}`;
        let redisClient = await rds.getCacheConnection(process.env.cacheURL);
        await redisClient.del(cacheKey);
        await redisClient.quit();
        redisClient = null;
        return true;
    } catch (error) {
        console.log("Failed to save Gemini File Store name in DB:", error);
        throw error;
    }
}
