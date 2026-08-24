/**
 * AI Suggestions Lambda Function
 *
 * Main handler for generating AI-powered conversation suggestions based on:
 * - Knowledge base files stored in S3
 * - Complete chat conversation history
 * - User-specific LLM configurations and instructions
 *
 * The function integrates with Google's Gemini AI through a dedicated prompt manager module
 * that handles all prompt generation, API interactions, and response parsing.
 */
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const jwt = require("rds/node_modules/jsonwebtoken");
const rds = require("rds");
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const rds_response = rds.response;
let genai;
let bucketName;
let modelName;
let GoogleGenAI;
exports.handler = async (event) => {
  // Dynamically import ES Module
  if (!GoogleGenAI) {
    const genaiModule = await import("rds/node_modules/@google/genai/dist/node/index.mjs");
    GoogleGenAI = genaiModule.GoogleGenAI;
  }
  try {
    return await Promise.race([handleRequest(event)]);
  } catch (error) {
    console.error("Handler error:", error);
    return response(500, { error: "Something went wrong" }, rds_response);
  }
};

async function handleRequest(event) {
  bucketName = process.env.knowledgeBaseS3BucketName;
  modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const omniManaged = event.queryStringParameters?.omniManaged;

  try {
    const authResult = authenticateRequest(event);
    if (authResult.error) return authResult.error;
    
    const requestData = parseRequestBody(event);
    if (requestData.error) return requestData.error;

    // OPTIMIZATION: Parallelize independent I/O operations
    const [llmConfig, agentLimitCheck, geminiCacheKey] = await Promise.all([
      fetchAndValidateLLMConfig(authResult.userId, omniManaged),
      checkAgentTokenLimit({
        agentId: authResult.agentId,
        applyAgentTokenLimit: requestData.applyAgentTokenLimit,
        customerId: authResult.userId
      }),
      requestData.initialContactId ? fetchGeminiCacheKey(requestData.initialContactId) : Promise.resolve(null)
    ]);

    if (llmConfig.error) return llmConfig.error;
    if (agentLimitCheck.exceeded) {
      return response(430, "Agent token limit exceeded for this month", rds_response);
    }

    genai = new GoogleGenAI({ apiKey: llmConfig.config.ApiKey });
    console.log("Gemini cache key:", { geminiCacheKey });

    const prompts = await buildPrompts(llmConfig.config, requestData, geminiCacheKey);
    const geminiResult = await invokeGeminiAPI(llmConfig.config, prompts, geminiCacheKey);
    if (geminiResult.error) return geminiResult.error;

    const agentTokenUsage = calculateTokenUsage(
      geminiResult.result,
      prompts.dynamicPrompt,
      geminiResult.text
    );

    // OPTIMIZATION: Send token tracking to SQS async (fire and forget)
    // Don't await - it runs in background
    persistTokenUsageAsync(llmConfig.config, geminiResult, prompts.dynamicPrompt, authResult.userId);
    saveAndUpdateAgentTokenConsumptionAsync({
      agentId: authResult.agentId,
      agentName: authResult.agentName,
      tokenUsed: agentTokenUsage.totalTokens,
      customerId: authResult.userId
    });

    return parseAndFormatResponse(geminiResult.text);
  } catch (error) {
    console.error("Handler request error:", error);
    return response(500, `Internal server error`, rds_response);
  }
}

function authenticateRequest(event) {
  const token = event.headers.bearer;
  if (!token) {
    return { error: response(401, "Missing authorization token", rds_response) };
  }

  const decoded = jwt.decode(token.replace("Bearer ", ""));
  const userId = rds.decrypt(decoded["userId"]);
  const agentId = decoded["agentId"];
  const agentName = decoded["userName"];
  return { userId, agentId, agentName };
}

async function fetchAndValidateLLMConfig(userId, omniManaged) {
  const llmConfig = await getLLMConfig(userId, omniManaged);
  console.log("LLM Config:", llmConfig);
  
  if (!llmConfig) {
    return { error: response(404, "LLM configuration not found for user", rds_response) };
  }

  const tokenLimitCheck = await checkTokenLimit(llmConfig);
  if (tokenLimitCheck.exceeded) {
    return { error: response(429, tokenLimitCheck.message, rds_response) };
  }

  return { config: llmConfig };
}

function parseRequestBody(event) {
  try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const messages = body?.messages;
    const channel = body?.channel || "chat";
    const initialContactId = body?.initialContactId;

    if (!messages || !Array.isArray(messages)) {
      return { error: response(400, "messages array is required", rds_response) };
    }

    return {
      messages,
      channel,
      initialContactId,
      applyAgentTokenLimit: body?.applyAgentTokenLimit === true
    };

  } catch (parseError) {
    console.error("Request body parse error:", parseError);
    return { error: response(400, "Invalid request body format", rds_response) };
  }
}

async function fetchGeminiCacheKey(initialContactId) {
  let redisClient = null;
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    const cached = await redisClient.get(`aiContextSummary_${initialContactId}`);
    await redisClient.quit();
    
    if (cached) {
      const cacheData = JSON.parse(cached);
      return cacheData.geminiCacheKey || null;
    }
    return null;
  } catch (error) {
    console.error("Error fetching Gemini cache key:", error);
    if (redisClient) await redisClient.quit();
    return null;
  }
}

async function buildPrompts(llmConfig, requestData, geminiCacheKey) {
  // OPTIMIZATION: Extract system instruction and dynamic prompt in parallel
  const systemInstructionPromise = geminiCacheKey ? Promise.resolve(null) : createSystemInstruction(llmConfig, requestData.channel);
  
  const chatHistory = requestData.messages
    .map((msg) => `${msg.role}: ${stripHtmlTags(msg.content)}`)
    .join("\n");
  const lastUserMessage = stripHtmlTags(
    requestData.messages.filter((msg) => msg.role === "user").pop()?.content || ""
  );
  const dynamicPromptPromise = createDynamicPrompt(chatHistory, lastUserMessage);

  const [systemInstruction, dynamicPrompt] = await Promise.all([
    systemInstructionPromise,
    dynamicPromptPromise
  ]);

  return { systemInstruction, dynamicPrompt };
}

async function invokeGeminiAPI(llmConfig, prompts, geminiCacheKey) {
  console.log({
    modelName,
    dynamicPrompt: prompts.dynamicPrompt,
    systemInstruction: prompts.systemInstruction,
    geminiFileStoreName: llmConfig.geminiFileStoreName,
    geminiCacheKey,
    genai,
  });

  try {
    let result;
    
    if (geminiCacheKey) {
      console.log("Using Gemini cached context");
      result = await genai.models.generateContent({
        model: modelName,
        contents: prompts.dynamicPrompt,
        config: {
          cachedContent: geminiCacheKey
        }
      });
    } else {
      console.log("Using file search with system instructions");
      result = await genai.models.generateContent({
        model: modelName,
        contents: prompts.dynamicPrompt,
        config: {
          systemInstruction: prompts.systemInstruction,
          tools: [
            {
              fileSearch: {
                fileSearchStoreNames: [llmConfig.geminiFileStoreName],
                topK: 10,
              },
            },
          ],
        },
      });
    }

    console.log("Gemini response:", result);
    const text = result?.text;
    console.log("Gemini response text length:", text);

    if (!text || text.trim() === "") {
      console.error("Gemini returned empty response");
      console.error("Possible reasons: content blocked, quota exceeded, or prompt too long");
      console.error("Dynamic prompt length:", prompts.dynamicPrompt.length);
      return { error: response(500, "Gemini API returned empty response - check logs for details", rds_response) };
    }

    return { text, result };
  } catch (apiError) {
    console.error("Gemini API error:", apiError);
    return { error: response(500, `Gemini API error: ${apiError.message}`, rds_response) };
  }
}

// OPTIMIZATION: Async version that doesn't block main response
async function persistTokenUsageAsync(llmConfig, geminiResult, dynamicPrompt, userId) {
  try {
    const tokenUsage = calculateTokenUsage(geminiResult.result, dynamicPrompt, geminiResult.text);
    await saveTokenConsumption({
      llmConfigId: llmConfig.id,
      tokenUsage: tokenUsage,
      customerId: userId,
      OmniManaged: llmConfig.OmniManaged,
      apiKey: llmConfig.ApiKey,
    });
  } catch (error) {
    console.error("Async token persistence failed (non-critical):", error);
  }
}

async function persistTokenUsage(llmConfig, geminiResult, dynamicPrompt, userId) {
  const tokenUsage = calculateTokenUsage(geminiResult.result, dynamicPrompt, geminiResult.text);
  await saveTokenConsumption({
    llmConfigId: llmConfig.id,
    tokenUsage: tokenUsage,
    customerId: userId,
    OmniManaged: llmConfig.OmniManaged,
    apiKey: llmConfig.ApiKey,
  });
}

function parseAndFormatResponse(text) {
  try {
    // ai_generated_code: extractAndParseJSON normalizes a top-level array to { suggestions: [...] }
    const jsonResponse = extractAndParseJSON(text);
    return formatSuggestions(jsonResponse.suggestions || []);
  } catch (parseError) {
    console.error("Failed to parse JSON response:", parseError);
    return formatFallbackSuggestions(text);
  }
}

function extractAndParseJSON(text) {
  const cleanedText = stripMarkdownCodeBlock(text);
  const arrayStart = cleanedText.indexOf("[");
  const objectStart = cleanedText.indexOf("{");
  const isArray = arrayStart !== -1 && (objectStart === -1 || arrayStart < objectStart);

  const jsonText = isArray 
    ? extractArrayJSON(cleanedText, arrayStart)
    : extractObjectJSON(cleanedText, objectStart);

  const parsed = JSON.parse(jsonText);
  // ai_generated_code: Gemini sometimes returns a bare suggestion array; wrap so downstream stays object-shaped
  if (Array.isArray(parsed)) {
    return { suggestions: parsed };
  }
  return parsed;
}

function stripMarkdownCodeBlock(text) {
  return text.trim()
    .replace(/^```json\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim();
}

function extractArrayJSON(text, startIndex) {
  // ai_generated_code: match the closing ] to the opening [, not lastIndexOf, so trailing prose or ] inside strings does not break JSON.parse
  const endIndex = findMatchingArrayCloseIndex(text, startIndex);

  if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
    throw new Error("No valid JSON array found");
  }

  const extracted = text.substring(startIndex, endIndex + 1);
  validateBracketMatching(extracted, "array");
  return extracted;
}

// ai_generated_code: from opening '[', return index of matching ']' respecting JSON strings and escapes
function findMatchingArrayCloseIndex(text, openIndex) {
  if (openIndex < 0 || text[openIndex] !== "[") {
    return -1;
  }

  const state = { depth: 0, inString: false, escapeNext: false };

  for (let i = openIndex; i < text.length; i++) {
    const matchedClose = applyArrayScanChar(text[i], state, i);
    if (matchedClose !== undefined) {
      return matchedClose;
    }
  }

  return -1;
}

// ai_generated_code: single-character step for array bracket matching; returns close index when depth returns to 0
function applyArrayScanChar(ch, state, index) {
  if (state.escapeNext) {
    state.escapeNext = false;
    return undefined;
  }
  if (state.inString) {
    applyArrayScanInString(ch, state);
    return undefined;
  }
  if (ch === '"') {
    state.inString = true;
    return undefined;
  }
  return applyArrayScanBracket(ch, state, index);
}

// ai_generated_code: handle characters inside a JSON string (escapes and closing quote)
function applyArrayScanInString(ch, state) {
  if (ch === "\\") {
    state.escapeNext = true;
  } else if (ch === '"') {
    state.inString = false;
  }
}

// ai_generated_code: handle '[' / ']' when not inside a string
function applyArrayScanBracket(ch, state, index) {
  if (ch === "[") {
    state.depth++;
    return undefined;
  }
  if (ch === "]") {
    state.depth--;
    if (state.depth === 0) {
      return index;
    }
  }
  return undefined;
}

function extractObjectJSON(text, startIndex) {
  let endIndex = text.lastIndexOf("}");

  if (startIndex !== -1 && (endIndex === -1 || endIndex <= startIndex)) {
    endIndex = attemptObjectRepair(text);
  }

  if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
    throw new Error("No valid JSON object found");
  }

  const extracted = text.substring(startIndex, endIndex + 1);
  validateBracketMatching(extracted, "object");
  return extracted;
}

function attemptObjectRepair(text) {
  const lastCompleteText = text.lastIndexOf('"text"');
  if (lastCompleteText !== -1) {
    const repairedText = text.substring(0, lastCompleteText) + "}]}}";
    return repairedText.lastIndexOf("}");
  }
  return -1;
}

function validateBracketMatching(text, type) {
  if (type === "array") {
    const openBrackets = (text.match(/\[/g) || []).length;
    const closeBrackets = (text.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
      throw new Error("Incomplete JSON array structure");
    }
  } else {
    const openBraces = (text.match(/{/g) || []).length;
    const closeBraces = (text.match(/}/g) || []).length;
    if (openBraces !== closeBraces) {
      throw new Error("Incomplete JSON object structure");
    }
  }
}

function formatSuggestions(suggestions) {
  return response(
    200,
    {
      suggestions: suggestions.map((suggestion, index) => {
        const now = new Date();
        const dateTime = now.toISOString().replace(/[-:T.]/g, "").slice(0, 14);
        const uniqueId = `${dateTime}_${now.getMilliseconds()}_${index + 1}`;
        const confidenceLevel = suggestion.confidence === "High" ? "High" : "Medium";
        return {
          id: uniqueId,
          text: suggestion.text || "No suggestion found.",
          confidence: confidenceLevel,
        };
      }),
    },
    rds_response
  );
}

function formatFallbackSuggestions(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const suggestions = [];

  if (lines.length >= 2) {
    const now = new Date();
    const dateTime = now.toISOString().replace(/[-:T.]/g, "").slice(0, 14);
    const ms = now.getMilliseconds();

    suggestions.push({
      id: `${dateTime}_${ms}_1`,
      text: lines[0],
      confidence: "High",
    });
    suggestions.push({
      id: `${dateTime}_${ms + 1}_2`,
      text: lines[1],
      confidence: "Medium",
    });
  }
  return response(200, { suggestions }, rds_response);
}

function response(status, message, response) {
  response.statusCode = status;
  response.body =
    typeof message === "string"
      ? JSON.stringify({ message })
      : JSON.stringify(message);
  return response;
}

// Strip HTML tags from text
function stripHtmlTags(text) {
  if (!text) return "";
  return text.replace(/<[^>]*>/g, "").trim();
}

/**
 * Calculates token usage metrics from Gemini API response
 * @param {Object} result - Gemini API response object containing usage metadata
 * @param {string} prompt - Input prompt text
 * @param {string} responseText - Generated response text
 * @returns {Object} Token usage statistics including prompt, candidate, and total tokens
 */
function calculateTokenUsage(result, prompt, responseText) {
  const usage = result?.usageMetadata || {};
  // Fallback estimation if usage_metadata is not available
  const estimatedPromptTokens = Math.ceil(prompt.length / 4); // Rough estimation: 4 chars per token
  const estimatedResponseTokens = Math.ceil((responseText?.length || 0) / 4);

  return {
    promptTokens: usage.promptTokenCount || estimatedPromptTokens,
    candidatesTokens: usage.candidatesTokenCount || estimatedResponseTokens,
    totalTokens:
      usage.totalTokenCount || estimatedPromptTokens + estimatedResponseTokens,
    promptLength: prompt.length,
    responseLength: responseText?.length || 0,
  };
}

/**
 * Fetches LLM configuration for a specific user from Redis cache or database
 * @param {string} userId - The AWS Customer ID to lookup configuration for
 * @returns {Object|null} LLM configuration object with id, AWSCustomerID, TokenLimit, ContextStorage or null if not found
 */
async function getLLMConfig(userId, isOmniManaged) {
  let redisClient = null;
  let dbConnection = null;

  try {
    const cacheKey = `llm_config_${userId}_isOmniManaged_${isOmniManaged}`;
    
    // OPTIMIZATION: Parallelize Redis and system instruction fetching
    const [cachedConfig, systemInstructions] = await Promise.all([
      getCachedConfig(cacheKey),
      fetchSystemInstructions()
    ]);
    
    if (cachedConfig) {
      return buildConfigWithInstructions(cachedConfig, systemInstructions);
    }

    console.log("LLM config not in cache, fetching from database");
    const config = await fetchConfigFromDatabase(userId, isOmniManaged);
    
    if (config) {
      // OPTIMIZATION: Don't await caching - run async in background
      cacheConfigAsync(cacheKey, config).catch(err => 
        console.error("Background caching failed (non-critical):", err)
      );
    }

    return config;
  } catch (error) {
    console.error("Failed to fetch LLM configuration:", error);
    await cleanupConnections(redisClient, dbConnection);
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
      console.log("LLM config retrieved from Redis cache", cachedConfig);
      return JSON.parse(cachedConfig);
    }
    return null;
  } catch (error) {
    if (redisClient) await redisClient.quit();
    throw error;
  }
}

async function fetchSystemInstructions() {
  const systemInstructionKey = `ai_system_instructions`;
  let redisClient = null;
  
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    let systemInstructions = await redisClient.get(systemInstructionKey);
    await redisClient.quit();
    redisClient = null;

    if (systemInstructions) {
      console.log("System instructions retrieved from Redis cache");
      return typeof systemInstructions === "string" ? JSON.parse(systemInstructions) : systemInstructions;
    }

    return await fetchAndCacheSystemInstructionsFromS3(systemInstructionKey);
  } catch (error) {
    console.error("Error fetching system instructions:", error);
    if (redisClient) await redisClient.quit();
    throw error;
  }
}

async function fetchAndCacheSystemInstructionsFromS3(cacheKey) {
  let redisClient = null;
  try {
    const s3 = new S3Client();
    
    const mainCommand = new GetObjectCommand({
      Bucket: bucketName,
      Key: `system-instructions/system-instructions.json`,
    });
    
    const summaryCommand = new GetObjectCommand({
      Bucket: bucketName,
      Key: `system-instructions/summary-system-instructions.json`,
    });
    
    const [mainData, summaryData] = await Promise.all([
      s3.send(mainCommand),
      s3.send(summaryCommand)
    ]);
    
    const mainInstructions = JSON.parse(await mainData.Body.transformToString("utf-8"));
    const summaryInstructions = JSON.parse(await summaryData.Body.transformToString("utf-8"));
    
    const systemInstructions = {
      mainInstructions,
      summaryInstructions
    };
    
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    await redisClient.set(cacheKey, JSON.stringify(systemInstructions));
    await redisClient.expire(cacheKey, 3600);
    await redisClient.quit();
    
    console.log("System instructions fetched from S3 and cached in Redis");
    return systemInstructions;
  } catch (s3Error) {
    console.error("Failed to read system instructions from S3:", s3Error);
    if (redisClient) await redisClient.quit();
    return { mainInstructions: {}, summaryInstructions: {} };
  }
}

function buildConfigWithInstructions(cachedConfig, systemInstructions) {
  return {
    ...cachedConfig,
    systemInstructions
  };
}

async function fetchConfigFromDatabase(userId, isOmniManaged) {
  let dbConnection = null;
  try {
    const query = `SELECT id, AWSCustomerID, ApiKey, TokenLimit, ContextStorage, Instructions, OmniManaged, geminiFileStoreName FROM LLMConfiguration WHERE AWSCustomerID = ? AND OmniManaged = ?`;
    dbConnection = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(dbConnection, query, [userId, isOmniManaged]);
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
    await redisClient.expire(cacheKey, 3600);
    await redisClient.quit();
    console.log("LLM config stored in Redis cache");
  } catch (cacheError) {
    console.error("Failed to cache LLM configuration:", cacheError);
    if (redisClient) await redisClient.quit();
    // Continue execution even if caching fails
  }
}

// OPTIMIZATION: Async version that doesn't block main flow
async function cacheConfigAsync(cacheKey, config) {
  // Fire and forget - errors logged but don't affect main request
  try {
    const redisClient = await rds.getCacheConnection(process.env.cacheURL);
    await redisClient.set(cacheKey, JSON.stringify(config));
    await redisClient.expire(cacheKey, 3600);
    await redisClient.quit();
    console.log("LLM config stored in Redis cache (async)");
  } catch (cacheError) {
    console.error("Async caching failed (non-critical):", cacheError);
  }
}

async function cleanupConnections(redisClient, dbConnection) {
  if (redisClient) {
    await redisClient.quit();
  }
  if (dbConnection) {
    await rds.endConnection(dbConnection);
  }
}

/**
 * Pushes token consumption data to SQS for async processing and tracking
 * @param {number} llmConfigId - The LLM configuration ID this consumption belongs to
 * @param {Object} tokenUsage - Token usage object containing promptTokens, candidatesTokens, totalTokens
 * @param {string} customerId - The customer ID
 * @param {boolean} OmniManaged - Whether this is Omni managed
 */

async function saveTokenConsumption({
  llmConfigId,
  tokenUsage,
  customerId,
  OmniManaged,
  apiKey,
}) {
  try {
    // Prepare token consumption data for SQS
    const tokenData = {
      llmConfigId,
      customerId,
      promptTokenCount: tokenUsage.promptTokens,
      candidatesTokenCount: tokenUsage.candidatesTokens,
      totalTokenCount: tokenUsage.totalTokens,
      OmniManaged,
      monthYear: new Date().toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      }),
      apiKey,
    };

    // SQS message parameters
    const params = {
      MessageBody: JSON.stringify(tokenData),
      QueueUrl: process.env.tokenConsumptionSQSURL,
      MessageGroupId: `${customerId}_${Date.now()}`,
      MessageDeduplicationId: `${llmConfigId}_${Date.now()}_${Math.random()}`,
    };

    const sqsClient = new SQSClient();
    const command = new SendMessageCommand(params);
    await sqsClient.send(command);

    console.log("Token consumption data pushed to SQS successfully");
  } catch (error) {
    console.error("Failed to push token consumption to SQS:", error);
    // Don't throw error to avoid breaking the main flow
  }
}

/**
 * Prompt Manager Module
 *
 * Handles AI prompt template generation with strict grounding rules,
 * context clarity, and fallback handling to ensure reliable and safe outputs.
 *
 * This module constructs standardized prompts for generating AI-based
 * reply suggestions that strictly adhere to provided knowledge and chat context.
 */

/**
 * Builds the system instruction defining assistant behavior, output format,
 * grounding rules, and fallback mechanism.
 *
 * @param {Object} llmConfig - Configuration object containing optional custom instructions.
 * @returns {string} System instruction string.
 */
async function createSystemInstruction(llmConfig, channel) {
  const systemInstructions = llmConfig.systemInstructions?.mainInstructions || {};
  let systemPrompt =
    channel === "email"
      ? systemInstructions.email
      : systemInstructions.chat;

  if (llmConfig.Instructions?.trim()) {
    systemPrompt += `\n\nAdditional contextual or behavioral instructions:\n${llmConfig.Instructions.trim()}`;
  }
  return systemPrompt;
}

/**
 * Builds the dynamic runtime prompt to convey conversation context and latest message.
 *
 * @param {string} chatHistory - Full conversation transcript.
 * @param {string} lastUserMessage - Most recent customer message.
 * @returns {string} Dynamic conversation-specific prompt.
 */
async function createDynamicPrompt(chatHistory, lastUserMessage) {
  // OPTIMIZATION: Truncate chat history if too large to reduce tokens
  // Gemini is charged by tokens - reducing input tokens reduces cost and improves speed
  const MAX_HISTORY_CHARS = 4000; // Approximately 1000 tokens
  const truncatedHistory = chatHistory.length > MAX_HISTORY_CHARS 
    ? "..." + chatHistory.slice(-MAX_HISTORY_CHARS)
    : chatHistory;
  
  return `Complete Chat History:
${truncatedHistory}

Analyze the entire conversation to understand tone, intent, and context.
The last customer message is:
"${lastUserMessage}"

Using this chat history as context, and based on the file search tool results, generate exactly two reply suggestions following the required JSON format.  Do not include or infer external information.`;
}

/**
 * Checks if token limit has been exceeded for a given API key
 * @param {Object} llmConfig - LLM configuration object containing ApiKey and TokenLimit
 * @returns {Object} Object with exceeded flag and message
 */
async function checkTokenLimit(llmConfig) {
  if(llmConfig.OmniManaged !== 1) {
    return { exceeded: false };
  }
  let dbConnection = null;
  try {
    dbConnection = await rds.createConnectionwithDB(llmConfig.AWSCustomerID, false);

    const consumptionQuery = `SELECT totalTokenCount FROM LLMTokenConsumption WHERE apiKey = ? AND monthYear = ? AND OmniManaged = 1`;
    const consumptionResult = await rds.getRecordFromRDS(
      dbConnection,
      consumptionQuery,
      [llmConfig.ApiKey, new Date().toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      })]
    );
    const totalTokenCount = parseInt(
      consumptionResult[0]?.totalTokenCount || 0
    );
    const tokenLimit = parseInt(llmConfig.TokenLimit || 0);

    await rds.endConnection(dbConnection);

    if (totalTokenCount > tokenLimit) {
      return {
        exceeded: true,
        message:
          `You've reached your token limit. Please contact support to upgrade or get help.`,
      };
    }

    return { exceeded: false };
  } catch (error) {
    console.error("Failed to check token limit:", error);
    if (dbConnection) await rds.endConnection(dbConnection);
    throw error;
  }
}

async function checkAgentTokenLimit({
  agentId,
  applyAgentTokenLimit,
  customerId
}) {
  if (!applyAgentTokenLimit) {
    return { exceeded: false };
  }

  let dbConnection = null;
  try {
    dbConnection = await rds.createConnectionwithDB(customerId, false);

    const configQuery = `
      SELECT value 
      FROM Admin_Configurations_V2 
      WHERE configName = 'AgentTokenLimitValue'
    `;
    const configResult = await rds.getRecordFromRDS(dbConnection, configQuery);
    const maxTokenInMillions = parseInt(configResult[0]?.value || 0);
    const maxAllowedTokens = maxTokenInMillions * 1000000;

    const monthYear = new Date().toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });

    const consumptionQuery = `
      SELECT totalConsumedToken 
      FROM AgentLLMTokenConsumption 
      WHERE agentId = ? AND monthYear = ?
    `;
    const consumptionResult = await rds.getRecordFromRDS(
      dbConnection,
      consumptionQuery,
      [agentId, monthYear]
    );

    const totalConsumedToken = parseInt(
      consumptionResult[0]?.totalConsumedToken || 0
    );

    if (totalConsumedToken >= maxAllowedTokens) {
      return { exceeded: true };
    }

    return { exceeded: false };
  } catch (error) {
    console.error("Failed to check agent token limit:", error);
    throw error;
  } finally {
    if (dbConnection) await rds.endConnection(dbConnection);
  }
}

// OPTIMIZATION: Async version that doesn't block main response
async function saveAndUpdateAgentTokenConsumptionAsync({ agentId, agentName, tokenUsed, customerId }) {
  let dbConnection = null;
  const monthYear = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });

  try {
    dbConnection = await rds.createConnectionwithDB(customerId, false);

    const upsertQuery = `
      INSERT INTO AgentLLMTokenConsumption
        (agentId, agentName, monthYear, totalConsumedToken)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        totalConsumedToken = totalConsumedToken + VALUES(totalConsumedToken),
        agentName = VALUES(agentName)
    `;

    await rds.getRecordFromRDS(dbConnection, upsertQuery, [agentId, agentName, monthYear, tokenUsed]);

    console.log(`Agent ${agentName} (${agentId}) token usage updated by ${tokenUsed} tokens for ${monthYear}`);
  } catch (error) {
    console.error("Async agent token update failed (non-critical):", error);
  } finally {
    if (dbConnection) await rds.endConnection(dbConnection);
  }
}

async function saveAndUpdateAgentTokenConsumption({ agentId, agentName, tokenUsed, customerId }) {
  let dbConnection = null;
  const monthYear = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });

  try {
    dbConnection = await rds.createConnectionwithDB(customerId, false);

    const upsertQuery = `
      INSERT INTO AgentLLMTokenConsumption
        (agentId, agentName, monthYear, totalConsumedToken)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        totalConsumedToken = totalConsumedToken + VALUES(totalConsumedToken),
        agentName = VALUES(agentName)
    `;

    await rds.getRecordFromRDS(dbConnection, upsertQuery, [agentId, agentName, monthYear, tokenUsed]);

    console.log(`Agent ${agentName} (${agentId}) token usage updated by ${tokenUsed} tokens for ${monthYear}`);
  } catch (error) {
    console.error("Failed to persist agent token consumption:", error);
  } finally {
    if (dbConnection) await rds.endConnection(dbConnection);
  }
}

