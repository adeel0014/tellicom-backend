const rds = require("rds");
const secretsManager = require("@aws-sdk/client-secrets-manager");

exports.handler = async (event, context, callback) => {
  console.log("Starting syncSuperAdminConfigs", { event });

  const response = rds.response;

  try {
    // Fetch customer IDs from AWS Secrets Manager
    const customers = await getCustomerIds();

    if (customers.length === 0) {
      console.log("No customers found in Secrets Manager");
      response.statusCode = 200;
      response.body = JSON.stringify({
        message: "No customers found in Secrets Manager"
      });
      return callback(null, response);
    }

    const results = [];

    // Process each customer
    for (const customer of customers) {
      const customerId = customer.AWSCustomerID;

      try {
        console.log(`Processing customer: ${customerId}`);

        // Fetch configurations from omningage database
        const configData = await fetchCustomerConfigurations(customerId);

        if (!configData) {
          console.log(`No master config found for customer: ${customerId}`);
          results.push({
            customerId,
            status: 'skipped',
            reason: 'No master configuration found'
          });
          continue;
        }

        // Update Admin_Configurations_V2 in customer's database
        await syncAdminConfigurations(customerId, configData);

        results.push({
          customerId,
          status: 'success'
        });

        console.log(`Successfully synced configs for customer: ${customerId}`);

      } catch (err) {
        console.error(`Error processing customer ${customerId}:`, err);
        results.push({
          customerId,
          status: 'error',
          error: err.message
        });
      }
    }

    // Prepare response
    const successCount = results.filter(r => r.status === 'success').length;
    const errorCount = results.filter(r => r.status === 'error').length;
    const skippedCount = results.filter(r => r.status === 'skipped').length;

    response.statusCode = 200;
    response.body = JSON.stringify({
      message: "Configuration Sync completed",
      summary: {
        total: customers.length,
        success: successCount,
        errors: errorCount,
        skipped: skippedCount
      },
      details: results
    });

    callback(null, response);

  } catch (err) {
    console.error("Error in syncSuperAdminConfigs:", err);

    response.statusCode = 500;
    response.body = JSON.stringify({
      message: "Internal Server Error",
      error: err.message
    });
    callback(null, response);
  }
};

/**
 * Fetch customer configurations from omningage database
 */
async function fetchCustomerConfigurations(customerId) {
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB('omningage', false);
    const masterConfig = await fetchMasterConfig(conDB, customerId);
    
    if (!masterConfig) {
      await rds.endConnection(conDB);
      return null;
    }

    const llmConfig = await fetchLLMConfig(conDB, customerId);
    await rds.endConnection(conDB);

    return buildConfigObject(masterConfig, llmConfig);
  } catch (error) {
    console.error(`Error fetching configurations for customer ${customerId}:`, error);
    if (conDB) await rds.endConnection(conDB);
    throw error;
  }
}

async function fetchMasterConfig(conDB, customerId) {
  const query = `SELECT IQ, IqType, ConnectAdmin, MSTeams, Email, VideoCalling, 
                 Facebook, Whatsapp, Wallboard, InternalChat, SMS, CrmLite, 
                 AISuggestion, OmniManagedAiApi, AIFeature, ContextSummary, SubscriptionType, Evaluations, 
                 InternalCalling, TaskManagement, Twitter, CasesManagement, ProductFeedback 
                 FROM Master_Configuration WHERE AWSCustomerID = ?`;
  const result = await rds.getRecordFromRDS(conDB, query, [customerId]);
  return result.length > 0 ? result[0] : null;
}

async function fetchLLMConfig(conDB, customerId) {
  const query = `SELECT email, chat, OmniManaged 
                 FROM LLMConfiguration 
                 WHERE AWSCustomerID = ? AND Status = 'active' 
                 ORDER BY UpdatedAt DESC LIMIT 1`;
  return await rds.getRecordFromRDS(conDB, query, [customerId]);
}

function buildChannelJson(llmConfig) {
  const llm = llmConfig.length > 0 ? llmConfig[0] : { email: 0, chat: 0 };
  return JSON.stringify({ email: llm.email, chat: llm.chat });
}

function toBit(value) {
  return value ? 1 : 0;
}

function buildConfigObject(config, llmConfig) {
  return {
    CrmLite: toBit(config.CrmLite),
    InternalChat: toBit(config.InternalChat),
    VideoCalling: toBit(config.VideoCalling),
    Email: toBit(config.Email),
    SMS: toBit(config.SMS),
    AISuggestion: buildChannelJson(llmConfig),
    MSTeamsConfig: toBit(config.MSTeams),
    OmniManagedAiApi: config.OmniManagedAiApi,
    AIFeature: toBit(config.AIFeature),
    ContextSummary: toBit(config.ContextSummary),
    Evaluations: toBit(config.Evaluations),
    InternalCalling: toBit(config.InternalCalling),
    TaskManagement: toBit(config.TaskManagement),
    Twitter: toBit(config.Twitter),
    CasesManagement: toBit(config.CasesManagement),
    ProductFeedback: toBit(config.ProductFeedback)
  };
}

/**
 * Fetch customer IDs from AWS Secrets Manager
 */
async function getCustomerIds() {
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
    const customerIds = response.SecretList.map((secret) => ({
      AWSCustomerID: secret.Name.replace("omningage/Agent/", "")
    }));

    console.log(`Retrieved ${customerIds.length} customer IDs from Secrets Manager`);
    return customerIds;
  } catch (error) {
    console.error("Error fetching customer IDs from Secrets Manager:", error);
    throw error;
  }
}

/**
 * Sync configurations to Admin_Configurations_V2 table
 */
async function syncAdminConfigurations(customerId, configs) {
  try {
    
    // Update Admin_Configurations_V2 using CASE statement for efficiency
    const updateQuery = `UPDATE Admin_Configurations_V2 SET value = CASE 
    WHEN configName = 'CRM_Lite' THEN ?
    WHEN configName = 'InternalChat' THEN ?
    WHEN configName = 'VideoCalling' THEN ?
    WHEN configName = 'Email' THEN ?
    WHEN configName = 'SMS' THEN ?
    WHEN configName = 'AISuggestion' THEN ?
    WHEN configName = 'MSTeamsConfig' THEN ?
    WHEN configName = 'OmniManagedAiApi' THEN ?
    WHEN configName = 'AIFeature' THEN ?
    WHEN configName = 'ContextSummary' THEN ?
    WHEN configName = 'EvaluationsManagement' THEN ?
    WHEN configName = 'TwitterManagement' THEN ?
    WHEN configName = 'CasesManagement' THEN ?
    WHEN configName = 'EnableInternalCalling' THEN ?
    WHEN configName = 'TaskManagement' THEN ?
    WHEN configName = 'ProductFeedback' THEN ?
    END 
    WHERE configName IN ('CRM_Lite', 'InternalChat', 'VideoCalling', 'Email', 'SMS', 'AISuggestion', 'MSTeamsConfig', 'OmniManagedAiApi', 'AIFeature', 'ContextSummary', 'EvaluationsManagement', 'TwitterManagement', 'CasesManagement', 'EnableInternalCalling', 'TaskManagement', 'ProductFeedback')`;

    const conDB = await rds.createConnectionwithDB(customerId, false);
    const result = await rds.getRecordFromRDS(conDB, updateQuery, [
      configs.CrmLite,
      configs.InternalChat,
      configs.VideoCalling,
      configs.Email,
      configs.SMS,
      configs.AISuggestion,
      configs.MSTeamsConfig,
      configs.OmniManagedAiApi,
      configs.AIFeature,
      configs.ContextSummary,
      configs.Evaluations,
      configs.Twitter,
      configs.CasesManagement,
      configs.InternalCalling,
      configs.TaskManagement,
      configs.ProductFeedback
    ]);

    await rds.endConnection(conDB);

    console.log(`Admin config synced for customer ${customerId}:`, { affectedRows: result.affectedRows });

    return result;
  } catch (error) {
    console.error(`Error syncing admin config for customer ${customerId}:`, error);
    throw error;
  }
}