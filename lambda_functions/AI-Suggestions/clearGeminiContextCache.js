const rds = require('rds');

let GoogleGenAI;
let genai;

exports.handler = async (event, context, callback) => {
  try {
    // Dynamically import ES Module
    if (!GoogleGenAI) {
      const genaiModule = await import("rds/node_modules/@google/genai/dist/node/index.mjs");
      GoogleGenAI = genaiModule.GoogleGenAI;
    }
    const userId = event.headers.userid;
    const { initialContactId, omniManaged } = event.queryStringParameters || {};

    if (!initialContactId) {
      console.log('No initialContactId found in queryStringParameters');
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Missing required parameter: initialContactId"
      );
    }

    let redisClient = null;
    try {
      // Fetch cache data from Redis
      redisClient = await rds.getCacheConnection(process.env.cacheURL);
      const cachedData = await redisClient.get(`aiContextSummary_${initialContactId}`);

      if (!cachedData) {
        console.log(`No cache found for initialContactId: ${initialContactId}`);
        await redisClient.quit();
        return rds.apiSuccessResponse(
          callback,
          rds.apiResponseTypes.INFORMATION,
          rds.apiResponseCodes.OK_200,
          "No cache found to clear"
        );
      }

      const cacheInfo = JSON.parse(cachedData);
      const geminiCacheKey = cacheInfo.geminiCacheKey;

      // Delete from Redis
      await redisClient.del(`aiContextSummary_${initialContactId}`);
      await redisClient.quit();
      console.log(`Redis cache cleared for initialContactId: ${initialContactId}`);

      // Delete from Gemini if cache key exists
      if (geminiCacheKey) {
        if (!userId || omniManaged === undefined) {
          console.log('Missing userId or omniManaged, skipping Gemini cache deletion');
          return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Redis cache cleared successfully, Gemini cache skipped due to missing parameters"
          );
        }

        const decryptedUserId = rds.decrypt(userId);
        const llmConfig = await getLLMConfig(decryptedUserId, omniManaged);
        
        if (llmConfig?.ApiKey) {
          genai = new GoogleGenAI({ apiKey: llmConfig.ApiKey });
          await genai.caches.delete({ name: geminiCacheKey });
          console.log(`Gemini cache cleared: ${geminiCacheKey}`);
        }
      }

      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "Context cleared successfully"
      );
    } catch (error) {
      console.error('Error clearing context:', error);
      if (redisClient) await redisClient.quit();
      throw error;
    }
  } catch (error) {
    console.error('Handler error:', error);
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error"
    );
  }
};

async function getLLMConfig(userId, omniManaged) {
  try {
    const cacheKey = `llm_config_${userId}_isOmniManaged_${omniManaged}`;
    
    // Check Redis cache first
    const cachedConfig = await getCachedConfig(cacheKey);
    console.log("LLM config cache check completed", { cacheKey, cachedConfig });
    if (cachedConfig) {
      return cachedConfig;
    }
    
    // Fetch from database if not in cache
    console.log("LLM config not in cache, fetching from database");
    const config = await fetchConfigFromDatabase(userId, omniManaged);
    console.log("LLM config fetched from database", { config });
    if (config) {
      await cacheConfig(cacheKey, config);
    }
    
    return config;
  } catch (error) {
    console.error("Failed to fetch LLM configuration:", error);
    return null;
  }
}

async function getCachedConfig(cacheKey) {
  let redisClient = null;
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    const cachedConfig = await redisClient.get(cacheKey);
    await redisClient.quit();
    
    if (cachedConfig) {
      console.log("LLM config retrieved from Redis cache");
      return JSON.parse(cachedConfig);
    }
    return null;
  } catch (error) {
    if (redisClient) await redisClient.quit();
    throw error;
  }
}

async function fetchConfigFromDatabase(userId, omniManaged) {
  let dbConnection = null;
  try {
    const query = `
      SELECT id, AWSCustomerID, ApiKey, TokenLimit, Instructions, OmniManaged
      FROM LLMConfiguration 
      WHERE AWSCustomerID = ? AND OmniManaged = ?
      LIMIT 1
    `;
    
    dbConnection = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(dbConnection, query, [userId, omniManaged ? 1 : 0]);
    await rds.endConnection(dbConnection);
    
    return result[0] || null;
  } catch (error) {
    if (dbConnection) await rds.endConnection(dbConnection);
    throw error;
  }
}

async function cacheConfig(cacheKey, config) {
  let redisClient = null;
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    await redisClient.set(cacheKey, JSON.stringify(config));
    await redisClient.expire(cacheKey, 3600); // 1 hour TTL
    await redisClient.quit();
    console.log("LLM config stored in Redis cache");
  } catch (error) {
    console.error("Failed to cache LLM configuration:", error);
    if (redisClient) await redisClient.quit();
  }
}
