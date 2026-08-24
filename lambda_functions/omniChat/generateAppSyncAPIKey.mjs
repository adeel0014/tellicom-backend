import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const moment = require("rds/node_modules/moment");

import { SecretsManagerClient,
  GetSecretValueCommand, UpdateSecretCommand, ListSecretsCommand } from "@aws-sdk/client-secrets-manager";
import { AppSyncClient, CreateApiKeyCommand,
  ListApiKeysCommand, DeleteApiKeyCommand } from "@aws-sdk/client-appsync";

const secretClient = new SecretsManagerClient();
const appsyncClient = new AppSyncClient();

const SECRET_PREFIX = "omningage/Agent/";

export const handler = async () => {
  try {
    // Fetches customer IDs from Secrets Manager
    const customerIds = await getCustomerIds(); 
    if (customerIds?.length === 0) {
      console.log("No customer IDs found to update AppSync API keys.");
      return;
    }
    // Execute both functions in parallel
    const [appSyncApiKey] = await Promise.all([
      createAppSyncApikey(),
      deleteExpiredAppSyncApiKeys()
    ]);
    console.log("AppSync API key:", appSyncApiKey);

    if (!appSyncApiKey) {
      console.log("Failed to create a new AppSync API key.");
      return;
    }
    for (const customer of customerIds) {
      try {
        const secretName = `${SECRET_PREFIX}${customer.AWSCustomerID}`;

        // Fetch the secret details
        let secretDetails = await getSecret(secretName);
        secretDetails = JSON.parse(secretDetails);
        secretDetails.AppSyncApiKey = appSyncApiKey;

        // Update the secret in Secrets Manager with the new AppSync API key
        await updateSecret(secretName, secretDetails);
        console.log("AppSync API key updated successfully for customer ID:", customer.AWSCustomerID);
      } catch (error) {
        console.error(`Error updating AppSync API key for customer ${customer.AWSCustomerID}:`, error);
        continue;
      }
    }
  } catch (error) {
    console.error("Error updating AppSync API key:", { error });
    return { status: 500, body: "Error updating AppSync API key" };
  }
};

// Fetches the secret value from Secrets Manager
async function getSecret(secretName) {
  try {
    const params = {
      SecretId: secretName
    };
    const command = new GetSecretValueCommand(params);
    const secretResp = await secretClient.send(command);
    return secretResp.SecretString;
  } catch (error) {
    console.error("Error fetching secret:", { error });
    throw error;
  }
}

// Updates the secret value in Secrets Manager
async function updateSecret(secretName, secretString) {
  try {
    const command = new UpdateSecretCommand({
      SecretId: secretName,
      SecretString: JSON.stringify(secretString)
    });
    const resp = await secretClient.send(command);
    return resp;
  } catch (error) {
    console.error("Error updating secret:", { error });
    throw error;
  }
}

// Creates or fetches an AppSync API key based on the current time
const createAppSyncApikey = async () => {
  try {
    const currentTime = moment();
    const params = {
      apiId: process.env.appSyncId,
      description: `AppSync API Key created at: ${currentTime}`,
      expires: moment().add(2, "days").unix(), // 2 days from now
    };
    const command = new CreateApiKeyCommand(params);
    const response = await appsyncClient.send(command);
    return response.apiKey.id;
  } catch (error) {
    console.error("Error creating API key:", error);
    return null;
  }
};

const getCustomerIds = async () => {
  try {
    const command = new ListSecretsCommand({
      Filters: [
        {
          Key: "name",
          Values: [SECRET_PREFIX],
        },
      ],
    });
    const response = await secretClient.send(command);
    return response.SecretList.map((secret) =>
      ({ AWSCustomerID: secret.Name.replace(SECRET_PREFIX, "") })
    );
  } catch (error) {
    console.log("Error fetching custom IDs:", error);
    throw error;
  }
};

// Deletes expired AppSync API keys
const deleteExpiredAppSyncApiKeys = async () => {
  try {
    const listParams = {
      apiId: process.env.appSyncId
    };
    const listCommand = new ListApiKeysCommand(listParams);
    const response = await appsyncClient.send(listCommand);

    if (!response.apiKeys || response.apiKeys.length === 0) {
      console.log('No API keys found.');
      return;
    }

    const currentTime = moment().unix();
    const expiredKeys = response.apiKeys.filter(key => key.expires && key.expires < currentTime);

    if (expiredKeys.length === 0) {
      console.log('No expired API keys found.');
      return;
    }

    for (const expiredKey of expiredKeys) {
      try {
        const deleteParams = {
          apiId: process.env.appSyncId,
          id: expiredKey.id
        };

        const deleteCommand = new DeleteApiKeyCommand(deleteParams);
        await appsyncClient.send(deleteCommand);

        console.log(`Deleted expired API key: ${expiredKey.id}, expired at: ${moment.unix(expiredKey.expires).format()}`);
      } catch (deleteError) {
        console.error(`Error deleting API key ${expiredKey.id}:`, deleteError);
        // Continue with other keys instead of throwing
      }
    }
  } catch (error) {
    console.error('Error deleting expired AppSync API keys:', error);
    throw error;
  }
};