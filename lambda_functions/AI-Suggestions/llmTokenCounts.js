const jwt = require("rds/node_modules/jsonwebtoken");
const moment = require('rds/node_modules/moment-timezone');
const rds = require("rds");
const rds_response = rds.response;
let conDB;
/**
 * Gets total token consumption for a customer using customerId column
 * @param {string} customerId - The AWS Customer ID to get token consumption for
 * @returns {number} Total tokens consumed for this customer
 */

async function getTotalTokenConsumption(customerId, OmniManaged) {
  try {
    const startOfMonth = moment.utc().startOf('month').format('YYYY-MM-DD HH:mm:ss');
    const endOfMonth = moment.utc().endOf('month').format('YYYY-MM-DD HH:mm:ss');
    
    const query = `SELECT SUM(totalTokenCount) as totalConsumed FROM LLMTokenConsumption WHERE customerId = ? AND OmniManaged = ? AND createdAt >= ? AND createdAt <= ?`;
    
    const result = await rds.getRecordFromRDS(conDB, query, [customerId, OmniManaged,startOfMonth, endOfMonth]);
    console.log(result)
    return result[0]?.totalConsumed || 0;
  } catch (error) {
    console.error('Failed to fetch total token consumption:', error);
    return 0;
  }
}

/**
 * Gets TokenLimit for a customer from LLMConfiguration table
 * @param {string} customerId - The AWS Customer ID to get token limit for
 * @returns {number} Token limit for this customer
 */
async function getTokenLimit(customerId, omniManaged) {
  try {
    const query = `SELECT TokenLimit FROM LLMConfiguration WHERE AWSCustomerID = ? AND OmniManaged=? LIMIT 1`;
    const result = await rds.getRecordFromRDS(conDB, query, [customerId, omniManaged]);

    const response = {
      tokenLimit: result[0]?.TokenLimit || 0,
    };
    return response;
  } catch (error) {
    console.error('Failed to fetch token limit:', error);
    return { tokenLimit: 0, OmniManaged: 0 };
  }
}


exports.handler = async (event) => {
  const token = event?.headers?.Authorization;
  const omniManaged = event.queryStringParameters?.omniManaged; 
  conDB = await rds.createConnectionwithDB("omningage", false);
  
  
  if (!token) {
    return response(401, "Missing authorization token", rds_response);
  }
  
  try {
    const decoded = jwt.decode(token.replace('Bearer ', ''));
    const customerId = rds.decrypt(decoded['custom:UserId']);

    if (!customerId) {
      return response(400, "customerId not found in token", rds_response);
    }

    // Get total token consumption and limit for the customer
    const {tokenLimit} = await getTokenLimit(customerId, omniManaged);
    const totalTokenConsumed = await getTotalTokenConsumption(customerId, omniManaged);
    await rds.endConnection(conDB)
    return response(200, { totalTokenConsumed, tokenLimit }, rds_response);
    
  } catch (error) {
    await rds.endConnection(conDB)
    console.error("Error fetching token consumption:", error);
    return response(500, "Internal server error", rds_response);
  }
};

function response(status, data, response) {
  response.statusCode = status;
  response.body = JSON.stringify({
    statusCode: status,
    success: status >= 200 && status < 300,
    data: typeof data === "string" ? { message: data } : data
  });
  return response;
}