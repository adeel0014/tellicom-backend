let GoogleGenAI;

exports.handler = async (event) => {
    // Dynamically import ES Module
    if (!GoogleGenAI) {
        const genaiModule = await import("rds/node_modules/@google/genai/dist/node/index.mjs");
        GoogleGenAI = genaiModule.GoogleGenAI;
    }
    console.log(event);
    const { s3Url, filestoreId, apiKey } = JSON.parse(event.Records[0].body);
    const genAi = new GoogleGenAI({ apiKey });
    let token = null;
    console.log(genAi);
    try {
        while (true) {
            const params = {
                parent: filestoreId, // Using the first store from the list above
                config: {
                    pageSize: 20,
                    pageToken: token,
                },
            };
            console.log(params)
            const files = await genAi.fileSearchStores.documents.list(params);
            console.log(files.page[0]);
            token = files.paramsInternal.config.pageToken;
            const fileId = files.page
                .map((file) =>
                    file.customMetadata?.find((meta) => meta.key === "fileUri" && meta.stringValue === s3Url)
                        ? file.name
                        : null
                )
                .filter(Boolean)[0];
            console.log("File ID to delete:", fileId);
            console.time("deletion-time");
            try {
                if (fileId) {
                    await genAi.fileSearchStores.documents.delete({
                        name: fileId,
                        config: {
                            force: true,
                        },
                    });
                    console.log("Deleted document: ", fileId);
                }
            } catch (error) {
                console.log("Error deleting document:", error);
            }
            console.timeEnd("deletion-time");
            if (!token) break;
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "File is deleted from Gemini file store ",
            }),
        };
    } catch (error) {
        console.log("Error deleting file from Gemini file store:", error);
        throw error;
    }
};
