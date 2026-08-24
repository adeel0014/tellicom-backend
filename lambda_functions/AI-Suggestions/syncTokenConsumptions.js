const rds = require("rds");
const secretsManager = require("@aws-sdk/client-secrets-manager");

let omniDb = null;
exports.handler = async (event, context) => {
    try {
        omniDb = await rds.createConnectionwithDB("omningage", false);
        const customerDetails = await getCustomIds();
        const syncPromises = customerDetails.map((customer) =>
            syncOmniDbWithCustomerDbTokenConsumption(customer.AWSCustomerID)
        );
        await Promise.all(syncPromises);
        await rds.endConnection(omniDb);
        omniDb = null;

        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Token consumptions synced successfully" }),
        };
    } catch (error) {
        console.error("Error in processTokenConsumption handler:", { error });

        if (omniDb) {
            try {
                await rds.endConnection(omniDb);
                omniDb = null;
            } catch (closeError) {
                console.error(" Error closing DB connection:", closeError);
            }
        }
        throw error;
    }
};

const syncOmniDbWithCustomerDbTokenConsumption = async (customerId) => {
    try {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const monthYear = new Date(yesterday).toLocaleDateString("en-US", { month: "long", year: "numeric" });
        let customerDb = await rds.createConnectionwithDB(customerId, false);

        const customData = `select * from LLMTokenConsumption where monthYear = "${monthYear}"`;
        const rows = await rds.getRecordFromRDS(customerDb, customData, []);
        await rds.endConnection(customerDb);
        customerDb = null;

        const insertQuery = `INSERT INTO LLMTokenConsumption (monthYear,customerId,apiKey,llmConfigId,promptTokenCount,candidatesTokenCount,totalTokenCount,OmniManaged,createdAt,updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE promptTokenCount =  VALUES(promptTokenCount), candidatesTokenCount =  VALUES(candidatesTokenCount), totalTokenCount = VALUES(totalTokenCount)`;
        const insertPromises = rows.map(async (row) =>
            rds.getRecordFromRDS(omniDb, insertQuery, [
                row.monthYear,
                row.customerId,
                row.apiKey,
                row.llmConfigId,
                row.promptTokenCount,
                row.candidatesTokenCount,
                row.totalTokenCount,
                row.OmniManaged,
                row.createdAt,
                row.updatedAt,
            ])
        );
        await Promise.all(insertPromises);
    } catch (error) {
        console.error(`Error syncing token consumption for customer ${customerId}:`, error);
        throw error;
    }
};

const getCustomIds = async () => {
    try {
        const client = new secretsManager.SecretsManagerClient();
        const command = new secretsManager.ListSecretsCommand({
            Filters: [
                {
                    Key: "name",
                    Values: ["omningage/Agent/"],
                },
            ],
        });
        const response = await client.send(command);
        return response.SecretList.map((secret) =>
            ({ AWSCustomerID: secret.Name.replace("omningage/Agent/", "") })
        );
    } catch (error) {
        console.log("Error fetching custom IDs:", error);
        throw error;
    }
};
