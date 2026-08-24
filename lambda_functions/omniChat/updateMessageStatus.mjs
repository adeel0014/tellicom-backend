import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');

const IS_GROUP_TRUE = 1;
const IS_DELETED_FALSE = 0;

const buildStatusUpdateMutation = (agentId, message) => ({
  mutation: 'Publish',
  variables: {
    name: agentId,
    data: JSON.stringify({
      type: "OMNI_CHAT_MESSAGE_UPDATE",
      messageId: message.messageId,
      chatId: message.chatId,
      agentId: agentId,
      messageStatus: message.status.toUpperCase(),
    })
  }
});

const publishStatusUpdateToAppSync = async (agentId, messages) => {
  try {
    // Validate required parameters
    if (!agentId || !messages || !Array.isArray(messages) || messages.length === 0) {
      console.warn('Missing required parameters for AppSync notification:', { agentId, messages });
      return;
    }

    const appSyncUrl = process.env.appSyncUrl;
    const region = process.env.region;

    if (!appSyncUrl || !region) {
      console.warn('AppSync URL or region not configured, skipping AppSync notification');
      return;
    }

    // Publish each message status update to AppSync
    // Check if all messages have the same status
    const validMessages = messages.filter(message => message.messageId && message.status);
    if (validMessages.length === 0) {
      console.warn('No valid messages to process');
      return;
    }

    const firstStatus = validMessages[0].status.toUpperCase();
    const allSameStatus = validMessages.every(message => message.status.toUpperCase() === firstStatus);

    if (allSameStatus) {
      // Find message with latest timestamp and publish a single consolidated update
      const latestMessage = validMessages.reduce(
        (latest, current) => (new Date(current.timestamp) > new Date(latest.timestamp) ? current : latest),
        validMessages[0]
      );
      const mutationData = buildStatusUpdateMutation(agentId, latestMessage);
      await rds.publishToAppSync(mutationData, appSyncUrl, region);
    } else {
      // If statuses are different, send individual updates in parallel
      const publishPromises = validMessages.map(message =>
        rds.publishToAppSync(buildStatusUpdateMutation(agentId, message), appSyncUrl, region)
      );
      await Promise.all(publishPromises);
    }
    console.log('Message status updates published to AppSync successfully');
  } catch (error) {
    console.error('Error publishing status updates to AppSync:', error);
    // Don't throw error to avoid breaking the main flow
  }
};

export const handler = async (event, context, callback) => {
  console.log("[updateMessageStatus] Lambda invoked:", { event });
  try {
    await processSQSMessages(event.Records);
    return { statusCode: 200, body: 'SQS messages processed successfully' };
  } catch (error) {
    console.error('[updateMessageStatus] Error processing SQS messages:', error);
    return { statusCode: 500, body: 'Error processing SQS messages' };
  }
};

const processSQSMessages = async (records) => {
  const processPromises = records.map(record => processSingleSQSMessage(record));
  await Promise.all(processPromises);
};

const processSingleSQSMessage = async (record) => {
  let conDB;
  try {
    // Parse message body from SQS
    const messageBody = JSON.parse(record.body);

    if (!messageBody?.messages?.length) {
      console.log('[updateMessageStatus] No messages in payload, skipping');
      return;
    }

    const userId = messageBody.userId;
    const agentId = messageBody.agentId;
    const chatId = messageBody.chatId || messageBody.messages?.[0]?.chatId;
    const isGroup = messageBody.isGroup;

    console.log('[updateMessageStatus] Processing:', { chatId, agentId, isGroup, messageCount: messageBody.messages.length });

    conDB = await rds.createConnectionwithDB(userId, true);

    // Determine chat type
    const isGroupChat = await detectGroupChat(conDB, chatId, isGroup);
    console.log(`[updateMessageStatus] Detected flow: ${isGroupChat ? 'GROUP' : 'DIRECT'}`);

    if (isGroupChat) {
      await processGroupChatReadUpdate(conDB, chatId, agentId);
    } else {
      await processDirectChatStatusUpdate(conDB, messageBody, agentId);
    }

    await rds.endConnection(conDB);
    conDB = null;

    console.log(`[updateMessageStatus] SQS message ${record.messageId} processed successfully`);
  } catch (error) {
    console.error(`[updateMessageStatus] Error processing SQS message ${record.messageId}:`, { error, record });

    if (conDB) {
      await rds.endConnection(conDB);
    }
    // Re-throw error for SQS retry mechanism
    throw error;
  }
};

// ---------------------------------------------------------------------------
// Chat type detection
// ---------------------------------------------------------------------------

const detectGroupChat = async (conDB, chatId, isGroupFlag) => {
  // Honor explicit isGroup flag from payload if provided
  if (isGroupFlag === true) return true;
  if (isGroupFlag === false) return false;

  // Otherwise check Chats table
  const sql = `SELECT IsGroup FROM Chats WHERE ChatId = ? LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId]);
  return result?.length > 0 && result[0].IsGroup === IS_GROUP_TRUE;
};

// ---------------------------------------------------------------------------
// Direct chat status update (existing logic preserved)
// ---------------------------------------------------------------------------

const processDirectChatStatusUpdate = async (conDB, messageBody, agentId) => {
  console.log('[updateMessageStatus] Processing direct chat status update');

  const senderId = messageBody.senderId;
  const messageIds = messageBody.messages.map(m => m.messageId);
  const chatId = messageBody.messages[0].chatId;
  const status = messageBody.messages[0].status;

  // Update message statuses in RDS Messages table
  const updateSQL = `UPDATE Messages SET MessageStatus = ?, UpdatedAt = CURRENT_TIMESTAMP(6)
                     WHERE ChatId = ? AND MessageId IN (?)`;
  await rds.getRecordFromRDS(conDB, updateSQL, [status, chatId, messageIds]);

  // Set unread count to 0
  const resetUnreadSQL = `UPDATE ChatParticipants SET UnreadCount = ?
                          WHERE ChatId = ? AND UserId = ?`;
  await rds.getRecordFromRDS(conDB, resetUnreadSQL, [0, chatId, agentId]);

  console.log('[updateMessageStatus] Direct chat DB updates complete:', { chatId, status, messageCount: messageIds.length });

  // Publish status updates to AppSync for real-time updates
  await publishStatusUpdateToAppSync(senderId, messageBody.messages);
  console.log('[updateMessageStatus] Direct chat flow complete');
};

// ---------------------------------------------------------------------------
// Group chat read state update (new)
// ---------------------------------------------------------------------------

const processGroupChatReadUpdate = async (conDB, chatId, agentId) => {
  console.log('[updateMessageStatus] Processing group chat read state update:', { chatId, agentId });

  if (!agentId) {
    console.warn('[updateMessageStatus] agentId missing, skipping group read state update');
    return;
  }

  const timezone = await rds.getTimezone(conDB);
  const currentTime = await rds.formatTimezone(timezone, Date.now());
  console.log('[updateMessageStatus] Resolved timezone timestamp:', currentTime);

  const sql = `UPDATE ChatParticipants
               SET LastReadTimestamp = ?,
                   UnreadCount = 0
               WHERE ChatId = ?
                 AND UserId = ?
                 AND IsDeleted = ?`;

  const result = await rds.getRecordFromRDS(conDB, sql, [currentTime, chatId, agentId, IS_DELETED_FALSE]);
  console.log('[updateMessageStatus] Group read state updated:', { chatId, agentId, result });

  // No AppSync event for group read state updates
  console.log('[updateMessageStatus] Group chat flow complete (no AppSync publish)');
};