const rds = require('rds');
const { SecretsManagerClient, ListSecretsCommand } = require("@aws-sdk/client-secrets-manager");

const secretsClient = new SecretsManagerClient();

const SECRET_PREFIX = "omningage/Agent/";

exports.handler = async (event, context, callback) => {
  console.log("Deleting unknown call logs for all customers");
  const response = rds.response;
  
  try {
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
    let totalDeleted = 0;
    
    for (const customer of customers) {
      const customerId = customer.AWSCustomerID;
      
      try {
        console.log(`Processing customer: ${customerId}`);
        const deletedCount = await deleteUnknownCallLogs(customerId);
        totalDeleted += deletedCount;
        
        results.push({
          customerId,
          status: 'success',
          deletedRecords: deletedCount
        });
        
      } catch (err) {
        console.error(`Error processing customer ${customerId}:`, err);
        results.push({
          customerId,
          status: 'error',
          error: err.message
        });
      }
    }
    
    const successCount = results.filter(r => r.status === 'success').length;
    const errorCount = results.filter(r => r.status === 'error').length;
    
    response.statusCode = 200;
    response.body = JSON.stringify({
      status: 200,
      message: `Deleted ${totalDeleted} unknown call logs across ${successCount} customers`,
      summary: {
        total: customers.length,
        success: successCount,
        errors: errorCount,
        totalDeleted
      },
      details: results
    });
    callback(null, response);
  } catch (err) {
    console.error("Error deleting unknown call logs:", err);
    response.statusCode = 500;
    response.body = JSON.stringify({ error: err.message });
    callback(null, response);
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

    const response = await secretsClient.send(command);
    const customerIds = response.SecretList.map((secret) => ({
      AWSCustomerID: secret.Name.replace(SECRET_PREFIX, "")
    }));

    console.log(`Retrieved ${customerIds.length} customer IDs from Secrets Manager`);
    return customerIds;
  } catch (error) {
    console.error("Error fetching customer IDs from Secrets Manager:", error);
    throw error;
  }
};

const deleteUnknownCallLogs = async (customerId) => {
  let conDB = null;
  
  try {
    conDB = await rds.createConnectionwithDB(customerId, false);
    const sql = `DELETE FROM InternalCallLogs WHERE Action = 'unknown'`;
    
    const result = await rds.getRecordFromRDS(conDB, sql, []);
    await rds.endConnection(conDB);
    
    return result.affectedRows || 0;
  } catch (error) {
    console.error(`Error deleting unknown call logs for customer ${customerId}:`, error);
    if (conDB) await rds.endConnection(conDB);
    throw error;
  }
};