/**
 * AI Context Summary Lambda Function
 * 
 * Generates consolidated customer interaction summaries using historical contact data and Gemini LLM.
 * Triggered by SQS messages from API Gateway when agents receive contacts.
 * 
 * Flow:
 * 1. Validate agent AI permissions
 * 2. Check Redis cache for existing summary
 * 3. Fetch recent contacts and transcripts from S3
 * 4. Generate summary using Gemini LLM
 * 5. Cache in Redis and Gemini
 * 6. Publish to AppSync subscription
 * 7. Track token consumption
 */

const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { S3Client, GetObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const rds = require("rds");

let GoogleGenAI;

let genai;
let modelName;

exports.handler = async (event) => {
  // Dynamically import ES Module
  if (!GoogleGenAI) {
    const genaiModule = await import("rds/node_modules/@google/genai/dist/node/index.mjs");
    GoogleGenAI = genaiModule.GoogleGenAI;
  }
  
  modelName = process.env.GEMINI_MODEL  || "gemini-2.5-flash-lite";
  
  // On any error, processMessage re-throws so the whole batch is returned to SQS.
  // Total retry attempts are governed by the queue's redrive policy (maxReceiveCount = 3).
  for (const record of event.Records) {
    await processMessage(record);
  }
};

async function processMessage(record) {
  let initialContactId, agentId, redisClient;
  
  try {
    // Step 1: Parse SQS message
    const payload = JSON.parse(record.body);
    console.log("Processing context summary request:", payload);
    
    initialContactId = payload.initialContactId;
    agentId = payload.agentId;
    const validation = validatePayload(payload);
    if (!validation.valid) {
      console.error("Invalid payload:", validation.error);
      await publishSummary(initialContactId, agentId, "Customer context could not be generated.", true);
      return; // Skip invalid messages
    }
    
    const { userId, contactId, customerId, channel, omniManaged } = payload;
    const decryptedUserId = rds.decrypt(userId);
    
    // Create single Redis connection for entire process
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    
    // Step 3: Check Redis cache
    const cachedSummary = await checkCache(initialContactId, redisClient);
    if (cachedSummary) {
      console.log("Cache hit - publishing cached summary", cachedSummary);
      await redisClient.quit();
      await publishSummary(initialContactId, agentId, cachedSummary.summary, false);
      return;
    }
    
    // Step 4: Fetch LLM configuration
    const llmConfig = await getLLMConfig(decryptedUserId, omniManaged, redisClient);
    if (!llmConfig) {
      console.error("LLM configuration not found");
      await redisClient.quit();
      return;
    }

    await redisClient.quit();
    redisClient = null;
    
    const tokenCheck = await checkTokenLimit(llmConfig);
    if (tokenCheck.exceeded) {
      console.error("Token limit exceeded:", tokenCheck.message);
      await publishSummary(
        initialContactId,
        agentId,
        "The system is unable to generate the customer context summary. It looks like the token limit has been reached. Please contact your admin to reset it.",
        true);
      return;
    }
    
    genai = new GoogleGenAI({ apiKey: llmConfig.ApiKey });
    
    // Step 5: Fetch recent contacts
    const contacts = await fetchRecentContacts(userId, customerId, contactId);
    if (!contacts || contacts.length === 0) {
      console.log("No recent contacts found");
      await publishSummary(
        initialContactId,
        agentId,
        "No interaction history available yet. This seems to be their first interaction with us.",
        true);
      return;
    }
    
    // Step 6: Fetch and filter transcripts
    const transcripts = await fetchTranscripts(contacts, userId);
    const filteredData = filterTranscriptData(transcripts);
    
    // Step 7: Build prompts
    const systemInstruction = buildCombinedSystemInstruction(llmConfig.systemInstructions);
    const dynamicPrompt = buildDynamicPrompt(filteredData);
    console.log("System instruction and dynamic prompt built for LLM", { systemInstruction, dynamicPrompt });
    
    // Step 8: Generate both summaries with single Gemini call
    const geminiResult = await generateSummary(systemInstruction, dynamicPrompt);
    
    const summaries = parseSummaries(geminiResult.text);

    // If Gemini returned an effectively empty summary, throw so SQS retries the message
    // (up to maxReceiveCount = 3). The throw happens BEFORE any caching, so retries
    // will re-invoke Gemini instead of replaying a cached empty result.
    if (isSummaryEmpty(summaries.concise)) {
      throw new Error("Gemini returned an empty summary");
    }
    
    // Step 9: Cache main system instructions and detailed summary in Gemini context cache
    const geminiCacheKey = await cacheInGemini(llmConfig.systemInstructions, llmConfig.geminiFileStoreName, summaries.detailed);

    // Step 8b: Persist risk indicator flag to database
    // Step 10: Cache both summaries in Redis
    await Promise.all([
      cacheInRedis(initialContactId, summaries, contactId, customerId, channel, geminiCacheKey),
      saveAiContextSummaryFlag(userId, agentId, contactId, channel, payload.queueId, summaries.concise.CustomerBackground.RiskIndicator)
    ]);

    // Step 11: Publish concise summary to AppSync
    await publishSummary(initialContactId, agentId, summaries.concise, false);
    
    // Step 12: Track token consumption
    await trackTokenConsumption(llmConfig, geminiResult, dynamicPrompt, userId, contactId, initialContactId);
    
    console.log("Context summary generated successfully");
    
  } catch (error) {
    console.error("Error processing message:", { error, initialContactId, agentId });
    if (redisClient) await redisClient.quit();

    // Only notify the agent after SQS has exhausted all retries (maxReceiveCount = 3
    // on the queue's redrive policy). ApproximateReceiveCount is incremented by SQS
    // for each delivery, so on the 3rd attempt this is the final try before the
    // message moves to the DLQ.
    const MAX_RECEIVE_COUNT = 3;
    const receiveCount = parseInt(record.attributes?.ApproximateReceiveCount || "1", 10);
    if (receiveCount >= MAX_RECEIVE_COUNT) {
      await publishSummary(
        initialContactId,
        agentId,
        "Customer context could not be generated.",
        true
      );
    }

    // Re-throw so the handler reports this message as failed and SQS retries it.
    // Total attempts are controlled by the queue's redrive policy (maxReceiveCount = 3).
    throw error;
  }
}

function validatePayload(payload) {
  const required = ['userId', 'contactId', 'initialContactId', 'customerId', 'channel', 'agentId', 'omniManaged'];
  
  for (const field of required) {
    if (field === 'omniManaged') {
      if (payload[field] !== 0 && payload[field] !== 1) {
        return { valid: false, error: 'omniManaged must be 0 or 1' };
      }
    } else if (!payload[field]) {
      return { valid: false, error: `Missing required field: ${field}` };
    }
  }
  
  if (!['CHAT', 'VOICE'].includes(payload.channel)) {
    return { valid: false, error: 'Invalid channel' };
  }
  
  return { valid: true };
}

async function checkCache(initialContactId, redisClient) {
  try {
    const cached = await redisClient.get(`aiContextSummary_${initialContactId}`);
    return cached ? JSON.parse(cached) : null;
  } catch (error) {
    console.error("Cache check error:", error);
    throw error;
  }
}

async function getLLMConfig(userId, omniManaged, redisClient) {
  try {
    const cacheKey = `llm_config_${userId}_isOmniManaged_${omniManaged}`;
    const systemInstructions = await fetchSystemInstructions(redisClient);
    
    const cachedConfig = await getCachedConfig(cacheKey, redisClient);
    if (cachedConfig) {
      return { ...cachedConfig, systemInstructions };
    }
    
    console.log("LLM config not found in cache, fetching from database");
    const config = await fetchConfigFromDatabase(userId, omniManaged);
    if (config) {
      await cacheConfig(cacheKey, config, redisClient);
    }
    
    return config ? { ...config, systemInstructions } : null;
  } catch (error) {
    console.error("Failed to fetch LLM configuration:", error);
    throw error;
  }
}

async function getCachedConfig(cacheKey, redisClient) {
  try {
    const cachedConfig = await redisClient.get(cacheKey);
    if (cachedConfig) {
      return JSON.parse(cachedConfig);
    }
    return null;
  } catch (error) {
    console.log("Error fetching LLM config from cache:", error);
    return null;
  }
}

async function fetchConfigFromDatabase(userId, omniManaged) {
  let dbConnection = null;
  try {
    const query = `
      SELECT id, AWSCustomerID, ApiKey, TokenLimit, ContextStorage, Instructions, OmniManaged, geminiFileStoreName
      FROM LLMConfiguration 
      WHERE AWSCustomerID = ? AND OmniManaged = ?`;
    
    dbConnection = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(dbConnection, query, [userId, omniManaged ? 1 : 0]);
    await rds.endConnection(dbConnection);
    
    return result[0] || null;
  } catch (error) {
    if (dbConnection) await rds.endConnection(dbConnection);
    throw error;
  }
}

async function cacheConfig(cacheKey, config, redisClient) {
  try {
    await redisClient.set(cacheKey, JSON.stringify(config));
    await redisClient.expire(cacheKey, 3600); // 1 hour TTL
  } catch (error) {
    console.error("Failed to cache LLM configuration:", error);
  }
}

async function checkTokenLimit(llmConfig) {
  try {
    if (llmConfig.OmniManaged !== 1) {
      return { exceeded: false };
    }
    const query = `
    SELECT totalTokenCount 
    FROM LLMTokenConsumption 
    WHERE apiKey = ? AND monthYear = ? AND OmniManaged = 1`;

    const monthYear = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const conDB = await rds.createConnectionwithDB(llmConfig.AWSCustomerID, false);
    const result = await rds.getRecordFromRDS(conDB, query, [llmConfig.ApiKey, monthYear]);
    await rds.endConnection(conDB);

    const totalTokenCount = parseInt(result[0]?.totalTokenCount || 0);
    const tokenLimit = parseInt(llmConfig.TokenLimit || 0);

    if (totalTokenCount > tokenLimit) {
      return {
        exceeded: true,
        message: "Token limit exceeded. Please contact support."
      };
    }

    return { exceeded: false };
  } catch (error) {
    console.error("Error while checking LLM Token Limit:", error, llmConfig);
    throw error;
  }
}

async function fetchRecentContacts(userId, customerId, currentContactId) {
  try {
    const query = `
    SELECT 
      ContactId, 
      ContactAddress,
      ContactChannel,
      RecordingId,
      InitiationTimestamp,
      Feedback as NPS
    FROM Reporting_Call_Detail
    WHERE ContactAddress = ?
      AND ContactId != ?
      AND InitiationTimestamp >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      AND ContactChannel IN ('CHAT', 'VOICE')
    ORDER BY InitiationTimestamp DESC
    LIMIT 5
  `;

    const conDB = await rds.createConnectionwithDB(userId, true);
    const result = await rds.getRecordFromRDS(conDB, query, [customerId, currentContactId]);
    await rds.endConnection(conDB);

    return result;
  } catch (error) {
    console.error("Error while fetching Recent Contacts:", error, userId, customerId, currentContactId);
    throw error;
  }
}

async function fetchTranscripts(contacts, userId) {
  const conDB = await rds.createConnectionwithDB(userId, true);
  try {
    const { s3, S3BucketName } = await initializeS3Client(userId);
    const promises = contacts.map(async (contact) => {
      try {
        if (!contact.RecordingId) {
          console.log(`No RecordingId for contact ${contact.ContactId}`);
          return null;
        }

        const transcriptKey = await getTranscriptKey(conDB, contact, userId, s3, S3BucketName);
        if (!transcriptKey) {
          return null;
        }

        const transcriptContent = await fetchTranscriptContent(transcriptKey, s3, S3BucketName);
        const transcript = JSON.parse(transcriptContent);

        return {
          contactId: contact.ContactId,
          channel: contact.ContactChannel,
          date: contact.InitiationTimestamp,
          nps: contact.NPS,
          transcript
        };
      } catch (error) {
        console.error(`Failed to fetch transcript for ${contact.ContactId}:`, error);
        return null;
      }
    });

    const results = await Promise.all(promises);
    await rds.endConnection(conDB);
    return results.filter(r => r !== null);
  } catch (error) {
    console.error("Error fetching transcripts:", error);
    if (conDB) await rds.endConnection(conDB);
    return [];
  }
}

async function initializeS3Client(userId) {
  const getTokenData = await rds.getTokenForCrossRoleAccount(userId, undefined, 1200);
  const { stsResp, SecretData } = getTokenData;
  
  const s3 = stsResp ? new S3Client({
    region: stsResp.Region,
    credentials: {
      accessKeyId: stsResp.Credentials.AccessKeyId,
      secretAccessKey: stsResp.Credentials.SecretAccessKey,
      sessionToken: stsResp.Credentials.SessionToken
    }
  }) : new S3Client({});
  
  return { s3, S3BucketName: SecretData.S3BucketName };
}

async function getTranscriptKey(conDB, contact, userId, s3, S3BucketName) {
  const sqlQuery = `SELECT Location FROM Recordings WHERE RecordingId = ?`;
  const result = await rds.getRecordFromRDS(conDB, sqlQuery, [contact.RecordingId]);
  
  if (!result?.length || !result[0]?.Location) {
    console.log(`No recording location found for ${contact.RecordingId}`);
    return null;
  }
  
  const location = result[0].Location;
  const bucketName = location.substring(0, location.indexOf("/"));
  const isChat = contact.ContactChannel === 'CHAT' || location.includes('ChatTranscripts');
  
  if (isChat) {
    return await getChatTranscriptKey(location, contact.ContactId, bucketName, s3);
  } else {
    return await getVoiceTranscriptKey(location, contact.ContactId, bucketName, s3);
  }
}

async function getChatTranscriptKey(location, contactId, bucketName, s3) {
  const { year, month, day } = extractDateParts(location);
  const prefix = `Analysis/Chat/Redacted/${year}/${month}/${day}/${contactId}_analysis_redacted_`;
  const prefix1 = `Analysis/Chat/${year}/${month}/${day}/${contactId}_analysis_`;
  
  const returnedKey = await getBestKey(prefix, prefix1, bucketName, s3);
  return returnedKey?.Contents?.[0]?.Key || null;
}

async function getVoiceTranscriptKey(location, contactId, bucketName, s3) {
  const { year, month, day } = extractDateParts(location);
  const prefix = `Analysis/Voice/Redacted/${year}/${month}/${day}/${contactId}_analysis_redacted_`;
  const prefix1 = `Analysis/Voice/${year}/${month}/${day}/${contactId}_analysis_`;
  
  const returnedKey = await getBestKey(prefix, prefix1, bucketName, s3);
  return returnedKey?.Contents?.[0]?.Key || null;
}

function extractDateParts(location) {
  const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
  const matches = location.match(regex);
  return matches?.length > 3
    ? { year: matches[1], month: matches[2], day: matches[3] }
    : { year: '', month: '', day: '' };
}

async function getBestKey(prefix, prefix1, bucketName, s3) {
  const cmd1 = new ListObjectsV2Command({ Bucket: bucketName, Prefix: prefix, MaxKeys: 5 });
  const result1 = await s3.send(cmd1);
  
  if (result1?.Contents?.length > 0) {
    return result1;
  }
  
  if (prefix1) {
    const cmd2 = new ListObjectsV2Command({ Bucket: bucketName, Prefix: prefix1, MaxKeys: 5 });
    return await s3.send(cmd2);
  }
  
  return result1;
}

async function fetchTranscriptContent(key, s3, bucketName) {
  const command = new GetObjectCommand({ Bucket: bucketName, Key: key });
  const response = await s3.send(command);
  return await response.Body.transformToString();
}

function filterTranscriptData(transcripts) {
  return transcripts?.map(({ contactId, channel, date, transcript }) => {
    const messages = [];
    const awsSummary = transcript.ConversationCharacteristics?.ContactSummary?.PostContactSummary?.Content || "";
    
    let agentSentiment, customerSentiment;
    if (channel === 'VOICE') {
      agentSentiment = transcript.ConversationCharacteristics?.Sentiment?.OverallSentiment?.AGENT || null;
      customerSentiment = transcript.ConversationCharacteristics?.Sentiment?.OverallSentiment?.CUSTOMER || null;
    } else {
      agentSentiment = transcript.ConversationCharacteristics?.Sentiment?.OverallSentiment?.DetailsByParticipantRole?.AGENT || null;
      customerSentiment = transcript.ConversationCharacteristics?.Sentiment?.OverallSentiment?.DetailsByParticipantRole?.CUSTOMER || null;
    }
    
    if (transcript.Transcript && Array.isArray(transcript.Transcript)) {
      transcript.Transcript.forEach(msg => {
        const role = (msg.ParticipantRole || msg.ParticipantId)?.toUpperCase();
        if ((role === 'CUSTOMER' || role === 'AGENT') && msg.Content && (!msg.Type || msg.Type === 'MESSAGE')) {
          messages.push({
            role: role.toLowerCase(),
            content: msg.Content
          });
        }
      });
    }
    
    return {
      contactId,
      channel,
      date: new Date(date).toISOString(),
      awsSummary,
      agentSentiment,
      customerSentiment,
      messages
    };
  });
}

async function fetchSystemInstructions(redisClient) {
  const systemInstructionKey = `ai_system_instructions`;
  
  try {
    let systemInstructions = await redisClient.get(systemInstructionKey);

    if (systemInstructions) {
      return typeof systemInstructions === "string" ? JSON.parse(systemInstructions) : systemInstructions;
    }

    return await fetchAndCacheSystemInstructionsFromS3(systemInstructionKey, redisClient);
  } catch (error) {
    console.error("Error fetching system instructions:", error);
    return { mainInstructions: null, summaryInstructions: null };
  }
}

async function fetchAndCacheSystemInstructionsFromS3(cacheKey, redisClient) {
  try {
    const bucketName = process.env.knowledgeBaseS3BucketName;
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
    
    await redisClient.set(cacheKey, JSON.stringify(systemInstructions));
    await redisClient.expire(cacheKey, 3600);
    
    return systemInstructions;
  } catch (s3Error) {
    console.error("Failed to read system instructions from S3:", s3Error);
    return { mainInstructions: null, summaryInstructions: null };
  }
}

function buildCombinedSystemInstruction(systemInstructions) {
  if (systemInstructions?.summaryInstructions) {
    return JSON.stringify(systemInstructions.summaryInstructions);
  }
}

function parseSummaries(text) {
  try {
    let jsonText = text.trim().replace(/^```json\s*/i, "").replace(/\s*```\s*$/, "").trim();
    jsonText = jsonText.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const parsed = JSON.parse(jsonText);
    
    const conciseData = parsed.concise_summary || parsed.concise_summary_generation || parsed.concise || {};
    const detailedData = parsed.detailed_summary || parsed.detailed_summary_generation || parsed.detailed;

    let detailed = typeof detailedData === 'string' ? detailedData :
      Object.entries(detailedData || {}).map(([key, value]) => `${key}: ${value}`).join('\n\n');
    
    const concise = {
      "CustomerBackground": {
        "Summary": conciseData.CustomerBackground?.Summary || "",
        "RiskIndicator": conciseData.CustomerBackground?.RiskIndicator || ""
      },
      "LikelyIntent": {
        "Intent": conciseData.LikelyIntent?.Intent || "",
        "Confidence": conciseData.LikelyIntent?.Confidence || ""
      },
      "FollowUpAction": {
        "Summary": conciseData.FollowUpAction?.Summary || "",
        "Actions": conciseData.FollowUpAction?.Actions || "",
        "urgencyColor": conciseData.FollowUpAction?.urgencyColor || "orange"
      },
      "SuggestedApproach": Array.isArray(conciseData.SuggestedApproach) ? conciseData.SuggestedApproach : []
    };
    
    return { concise, detailed };
  } catch (error) {
    console.error("Failed to parse JSON summaries:", error);
    throw error;
  }
}



function buildDynamicPrompt(filteredData) {
  let prompt = "Customer Interaction History:\n\n";
  
  filteredData.forEach((contact, index) => {
    prompt += `Contact ${index + 1} [${contact.date} - ${contact.channel}]\n`;
    
    if (contact.awsSummary) {
      prompt += `Post-Contact Summary: ${contact.awsSummary}\n`;
    }
    
    if (contact.agentSentiment !== null) {
      prompt += `Agent Sentiment Score: ${contact.agentSentiment}\n`;
    }
    
    if (contact.customerSentiment !== null) {
      prompt += `Customer Sentiment Score: ${contact.customerSentiment}\n`;
    }
    
    if (contact.messages.length > 0) {
      prompt += "Transcript:\n";
      contact.messages.forEach(msg => {
        prompt += `${msg.role}: ${msg.content}\n`;
      });
    }
    
    prompt += "\n";
  });
  
  return prompt;
}

async function generateSummary(systemInstruction, dynamicPrompt) {
  try {
    const result = await genai.models.generateContent({
      model: modelName,
      contents: dynamicPrompt,
      config: {
        systemInstruction
      }
    });
    
    const text = result?.text;
    console.log("Gemini response received", text);
    if (!text || text.trim() === "") {
      throw new Error("Gemini returned empty response");
    }
    
    return { text: text.trim(), result };
  } catch (error) {
    console.error("Gemini API error:", error);
    throw error;
  }
}

async function cacheInGemini(systemInstructions, geminiFileStoreName, detailedSummary) {
  try {
    const mainInstructions = systemInstructions?.mainInstructions ? JSON.stringify(systemInstructions.mainInstructions) : "";
    const combinedContent = mainInstructions + "\n\n" + detailedSummary;
    const estimatedTokens = Math.ceil(combinedContent.length / 4);
    const minTokens = 2048;
    
    if (estimatedTokens < minTokens) {
      console.log(`Skipping Gemini cache - content below minimum (${estimatedTokens} tokens, min ${minTokens} required)`);
      return null;
    }
    
    const cache = await genai.caches.create({
      model: modelName,
      config: {
        contents: detailedSummary,
        systemInstruction: mainInstructions,
        tools: [
          {
            fileSearch: {
              fileSearchStoreNames: [geminiFileStoreName],
              topK: 10,
            },
          },
        ],
        ttlSeconds: 3600
      }
    });
    
    console.log("System instructions and detailed summary cached in Gemini:", cache);
    return cache.name;
  } catch (error) {
    console.error("Failed to cache in Gemini:", error.message);
    return null;
  }
}

async function cacheInRedis(initialContactId, summaries, contactId, customerId, channel, geminiCacheKey) {
  let redisClient = null;
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    
    const cacheData = {
      summary: summaries.concise,
      detailedSummary: summaries.detailed,
      contactId,
      customerId,
      channel,
      generatedAt: new Date().toISOString(),
      geminiCacheKey
    };
    
    // Cache both summaries with 4-hour TTL
    await redisClient.set(`aiContextSummary_${initialContactId}`, JSON.stringify(cacheData));
    await redisClient.expire(`aiContextSummary_${initialContactId}`, 14400);
    await redisClient.quit();
    console.log("Cached in Redis successfully");
  } catch (error) {
    console.error("Redis cache error:", error, summaries);
    if (redisClient) await redisClient.quit();
  }
}

function isSummaryEmpty(summary) {
  const riskIndicator = summary.CustomerBackground?.RiskIndicator;
  const hasRiskIndicator = Array.isArray(riskIndicator) ? riskIndicator.length > 0 : !!riskIndicator;
  const hasCustomerBackground = !!summary.CustomerBackground?.Summary || hasRiskIndicator;
  // Confidence on its own (e.g. "0% Confident") is not meaningful without an Intent.
  const hasLikelyIntent = !!summary.LikelyIntent?.Intent;
  const hasFollowUpAction = !!(summary.FollowUpAction?.Summary || summary.FollowUpAction?.Actions);
  const hasSuggestedApproach = Array.isArray(summary.SuggestedApproach) && summary.SuggestedApproach.length > 0;

  return !hasCustomerBackground && !hasLikelyIntent && !hasFollowUpAction && !hasSuggestedApproach;
}

async function publishSummary(initialContactId, agentId, summary, isError) {
  try {
    const appSyncUrl = process.env.appSyncUrl;
    const region = process.env.region;

    if (!appSyncUrl || !region) {
      console.warn('AppSync URL or region not configured, skipping AppSync notification');
      return;
    }
    
    if (!isError && summary) {
      if (isSummaryEmpty(summary)) {
        isError = true;
        summary = "Customer context could not be generated.";
      } else {
        const followUp = summary.FollowUpAction;
        const shouldIncludeFollowUp = followUp?.Summary && followUp?.Actions &&
          (followUp?.urgencyColor === "red" || followUp?.urgencyColor === "orange");
        
        if (!shouldIncludeFollowUp) {
          summary = { ...summary };
          delete summary.FollowUpAction;
        }
      }
    }
    
    const mutationData = {
      mutation: 'Publish',
      variables: {
        name: agentId,
        data: JSON.stringify({
          type: 'AI_CONTEXT_SUMMARY',
          agentId,
          initialContactId,
          ...(isError ? { error: summary } : { summary })
        })
      }
    };
    
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('AI context summary published to AppSync successfully');
  } catch (error) {
    console.error('Error publishing summary to AppSync:', error);
    throw error;
  }
}

const RISK_INDICATOR_TO_FLAG_TYPE = {
  'Watch for Frustration': 'frustration',
  'Watch for Escalation': 'escalation',
  'Compliance Sensitive': 'compliance',
  'Repeat Contact': 'repeat',
  'Churn Risk': 'churn'
};

// ai_generated_code: normalize LLM RiskIndicator (string or array) to unique trimmed display names
function normalizeRiskIndicatorNames(riskIndicator) {
  if (riskIndicator == null || riskIndicator === '') {
    return [];
  }
  if (Array.isArray(riskIndicator)) {
    const out = [];
    const seen = new Set();
    for (const item of riskIndicator) {
      if (typeof item !== 'string') continue;
      const t = item.trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
    return out;
  }
  if (typeof riskIndicator === 'string') {
    const t = riskIndicator.trim();
    return t ? [t] : [];
  }
  console.warn('unexpected RiskIndicator type, skipping', { type: typeof riskIndicator });
  return [];
}

// ai_generated_code: map display names to codes, resolve DB ids, bulk INSERT IGNORE for dup contact+flag
async function saveAiContextSummaryFlag(userId, agentId, contactId, channel, queueId, riskIndicator) {
  const names = normalizeRiskIndicatorNames(riskIndicator);
  const indicatorCodes = [];
  const seenCodes = new Set();
  for (const name of names) {
    const code = RISK_INDICATOR_TO_FLAG_TYPE[name];
    if (!code) {
      console.warn('risk indicator not in RISK_INDICATOR_TO_FLAG_TYPE, skipping', { name });
      continue;
    }
    if (seenCodes.has(code)) continue;
    seenCodes.add(code);
    indicatorCodes.push(code);
  }

  if (indicatorCodes.length === 0) {
    console.log('No matching risk indicator flag to persist:', { riskIndicator });
    return;
  }

  let conDB = null;
  try {
    conDB = await rds.createConnectionwithDB(userId, true);
    const placeholders = indicatorCodes.map(() => '?').join(', ');
    const selectSql = `SELECT Id, IndicatorCode FROM AIRiskIndicators WHERE IndicatorCode IN (${placeholders})`;
    const rows = await rds.getRecordFromRDS(conDB, selectSql, indicatorCodes);
    const codeToId = new Map((rows || []).map((r) => [r.IndicatorCode, r.Id]));

    for (const code of indicatorCodes) {
      if (!codeToId.has(code)) {
        console.warn('IndicatorCode not found in AI_Risk_Indicators, skipping', { code, contactId });
      }
    }

    const idsToInsert = indicatorCodes.map((c) => codeToId.get(c)).filter((id) => id != null);
    if (idsToInsert.length === 0) {
      await rds.endConnection(conDB);
      return;
    }

    const valuePlaceholders = idsToInsert.map(() => '(?, ?, ?, ?, ?)').join(', ');
    const insertSql = `INSERT IGNORE INTO AIContextFlags (ContactId, UserId, Channel, RiskIndicatorId, QueueId) VALUES ${valuePlaceholders}`;
    const insertParams = [];
    for (const rid of idsToInsert) {
      insertParams.push(contactId, agentId, channel, rid, queueId);
    }
    await rds.getRecordFromRDS(conDB, insertSql, insertParams);
    await rds.endConnection(conDB);
    console.log('Risk indicator flags saved:', { contactId, count: idsToInsert.length });
  } catch (error) {
    console.error("Failed to save risk indicator flag:", { error: error?.message, contactId, riskIndicator });
    if (conDB) await rds.endConnection(conDB);
  }
}

async function trackTokenConsumption(llmConfig, geminiResult, prompt, customerId, contactId, initialContactId) {
  try {
    const usage = geminiResult.result?.usageMetadata || {};
    const estimatedPromptTokens = Math.ceil(prompt.length / 4);
    const estimatedResponseTokens = Math.ceil((geminiResult.text?.length || 0) / 4);
    
    const tokenData = {
      llmConfigId: llmConfig.id,
      customerId,
      contactId,
      initialContactId,
      promptTokenCount: usage.promptTokenCount || estimatedPromptTokens,
      candidatesTokenCount: usage.candidatesTokenCount || estimatedResponseTokens,
      totalTokenCount: usage.totalTokenCount || estimatedPromptTokens + estimatedResponseTokens,
      OmniManaged: llmConfig.OmniManaged,
      monthYear: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      apiKey: llmConfig.ApiKey
    };
    
    const sqsClient = new SQSClient();
    const command = new SendMessageCommand({
      MessageBody: JSON.stringify(tokenData),
      QueueUrl: process.env.tokenConsumptionSQSURL,
      MessageGroupId: `${customerId}_${Date.now()}`,
      MessageDeduplicationId: `${llmConfig.id}_${Date.now()}_${Math.random()}`
    });
    
    await sqsClient.send(command);
    console.log("Token consumption tracked");
  } catch (error) {
    console.error("Failed to track token consumption:", error);
  }
}