const rds = require("rds");
 
exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
 
  let res = [];
  const includeFeatures = event.queryStringParameters?.feature === 'true';
 
  let conDB = await rds.createConnectionwithDB('omningage', false);
 
  try {
    // Fetch customer details
    const customersSQL = `
      SELECT AWSCustomerID, CompanyName
      FROM OmniCustomerDetails
    `;
    const customers = await rds.getRecordFromRDS(conDB, customersSQL);
    console.log("Customers:", customers);
 
    // Fetch master configurations
    const configSQL = `
      SELECT *
      FROM Master_Configuration
    `;
    const configs = await rds.getRecordFromRDS(conDB, configSQL);
    console.log("Configs:", configs);
 
    // Combine data custoemr details with their respective configurations
    const configMap = {};
    configs.forEach(cfg => {
      configMap[cfg.AWSCustomerID] = cfg;
    });
 
    res = customers.map(customer => {
      const result = {
        AWSCustomerID: customer.AWSCustomerID,
        CompanyName: customer.CompanyName
      };
 
      if (includeFeatures) {
        const cfg = configMap[customer.AWSCustomerID] || {};
        result.EnabledFeatures = Object.entries(cfg)
          .filter(([key, value]) => key !== 'AWSCustomerID' && value === 1)
          .map(([key]) => key);
      }
 
      return result;
    });
 
  } catch (err) {
    console.log("ERROR:", err);
  }
 
  try {
    console.log("Ending connection", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR while ending connection", err);
  }
 
  const response = rds.response;
  response.body = JSON.stringify(res);
  callback(null, response);
};