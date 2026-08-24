import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');

const IS_GROUP_TRUE = 1;
const IS_DELETED_FALSE = 0;

let messageData;

export const handler = async (event, context, callback) => {
  console.log("[sendMessage] Lambda invoked:", { event });
  try {
    // Process SQS messages
    await processSQSMessages(event.Records);
    return {
      status: 200,
      body: messageData
    };
  } catch (error) {
    console.error("[sendMessage] Error in handler:", { error, event });
    return {
      status: 500,
      body: "Error processing messages"
    };
  }
};

const processSQSMessages = async (records) => {
  try {
    const processPromises = records.map(record => processSingleSQSMessage(record));
    await Promise.all(processPromises);
  } catch (error) {
    console.error("[sendMessage] Error processing SQS messages:", { error });
    throw error; // Re-throw error to indicate failure
  }
};

const processSingleSQSMessage = async (record) => {
  let conDB;
  try {
    // Parse message body from SQS
    const messageBody = JSON.parse(record.body);

    const userId = messageBody.userId;
    let receiverId = messageBody.receiverId;
    let timezone = messageBody.timezone;
    const agentId = messageBody.agentId;

    let date;
    if (messageBody.dateTime) {
      date = messageBody.dateTime;
    } else {
      date = await rds.formatTimezone(timezone, Date.now());
    }
    conDB = await rds.createConnectionwithDB(userId, true);
    const senderName = await getSenderName(conDB, agentId);
    messageData = getMessageObject(messageBody, senderName, agentId, date);

    // Detect group vs direct chat
    const isGroup = await detectGroupChat(conDB, messageBody);
    console.log(`[sendMessage] Detected flow: ${isGroup ? 'GROUP' : 'DIRECT'} for chatId: ${messageData.chatId}`);

    if (isGroup) {
      await handleGroupMessageFlow(conDB, messageBody, agentId);
    } else {
      await handleDirectMessageFlow(conDB, messageBody, agentId, receiverId);
    }

    await rds.endConnection(conDB);
    conDB = null;

    console.log(`[sendMessage] SQS message ${record.messageId} processed successfully`);
  } catch (error) {
    console.error(`[sendMessage] Error processing SQS message ${record.messageId}:`, { error, record });

    if (conDB) {
      await rds.endConnection(conDB);
    }

    // Re-throw error for SQS retry mechanism
    throw error;
  }
};

// ---------------------------------------------------------------------------
// Group/Direct chat detection
// ---------------------------------------------------------------------------

const detectGroupChat = async (conDB, messageBody) => {
  // Honor explicit isGroup flag from payload if provided
  if (messageBody.isGroup === true) return true;
  if (messageBody.isGroup === false) return false;

  // Otherwise check Chats table
  const sql = `SELECT IsGroup FROM Chats WHERE ChatId = ? LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [messageBody.chatId]);
  return result?.length > 0 && result[0].IsGroup === IS_GROUP_TRUE;
};

// ---------------------------------------------------------------------------
// Direct chat flow (existing logic preserved)
// ---------------------------------------------------------------------------

const handleDirectMessageFlow = async (conDB, messageBody, agentId, receiverId) => {
  console.log('[sendMessage] Handling direct chat message:', { chatId: messageData.chatId, receiverId });

  // Publish message to AppSync for real-time updates
  await publishMessageToAppSync(receiverId, messageData);

  // Execute message operation
  if (messageBody.messageType === 'reaction' && messageBody.text === '') {
    // Delete reaction when same reaction is applied again
    await deleteMessage(conDB, messageBody.chatId, messageBody.messageId);
  } else {
    // Insert or update message
    await insertOrUpdateMessage(conDB, messageData);
  }

  // Save chat interaction data
  await saveChatInteractionData(conDB, agentId, receiverId, messageData);
};

// ---------------------------------------------------------------------------
// Group chat flow (new)
// ---------------------------------------------------------------------------

const handleGroupMessageFlow = async (conDB, messageBody, agentId) => {
  const chatId = messageData.chatId;
  console.log('[sendMessage] Handling group chat message:', { chatId, agentId });

  // Validate sender is an active participant
  const isSenderActive = await isActiveParticipant(conDB, chatId, agentId);
  if (!isSenderActive) {
    console.warn('[sendMessage] Sender is not an active participant, aborting group message:', { chatId, agentId });
    throw new Error('Sender is not an active participant of this group.');
  }
  console.log('[sendMessage] Sender is active participant');

  // For group messages, RecieverId must be null
  messageData.receiver = null;

  // Save message and update Chats.LastMessageTimestamp
  if (messageBody.messageType === 'reaction' && messageBody.text === '') {
    await deleteMessage(conDB, messageBody.chatId, messageBody.messageId);
  } else {
    await insertOrUpdateMessage(conDB, messageData);
  }

  // Update sender's read state and active participants' unread counts
  await saveGroupChatInteractionData(conDB, agentId, chatId, messageData.dateTime);

  // Publish AppSync event to the chatId channel (not individual receivers)
  console.log('[sendMessage] Publishing group message to AppSync chatId channel:', chatId);
  await publishMessageToAppSync(chatId, messageData);
};

const isActiveParticipant = async (conDB, chatId, userId) => {
  const sql = `SELECT UserId FROM ChatParticipants WHERE ChatId = ? AND UserId = ? AND IsDeleted = ? LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId, userId, IS_DELETED_FALSE]);
  return result?.length > 0;
};

const saveGroupChatInteractionData = async (conDB, agentId, chatId, timestamp) => {
  try {
    // Sender: reset unread count and update LastReadTimestamp
    const senderSQL = `UPDATE ChatParticipants
                       SET LastReadTimestamp = ?, UnreadCount = 0
                       WHERE ChatId = ? AND UserId = ? AND IsDeleted = ?`;
    await rds.getRecordFromRDS(conDB, senderSQL, [timestamp, chatId, agentId, IS_DELETED_FALSE]);
    console.log('[sendMessage] Sender LastReadTimestamp updated and UnreadCount reset:', { chatId, agentId });

    // Active participants except sender: increment unread count only (no LastReadTimestamp update)
    const othersSQL = `UPDATE ChatParticipants
                       SET UnreadCount = UnreadCount + 1
                       WHERE ChatId = ? AND UserId != ? AND IsDeleted = ?`;
    await rds.getRecordFromRDS(conDB, othersSQL, [chatId, agentId, IS_DELETED_FALSE]);
    console.log('[sendMessage] Active participants UnreadCount incremented (sender and removed users excluded):', { chatId, agentId });
  } catch (error) {
    console.error('[sendMessage] Error saving group chat interaction data:', { error: error.message, chatId, agentId });
    throw error;
  }
};

// ---------------------------------------------------------------------------
// AppSync publishing (shared)
// ---------------------------------------------------------------------------

const publishMessageToAppSync = async (channel, messageData) => {
  try {
    // Validate required parameters
    if (!channel || !messageData) {
      console.warn('[sendMessage] Missing required parameters for AppSync notification:', { channel, messageData });
      return;
    }

    const appSyncUrl = process.env.appSyncUrl;
    const region = process.env.region;

    if (!appSyncUrl || !region) {
      console.warn('[sendMessage] AppSync URL or region not configured, skipping AppSync notification');
      return;
    }

    // Prepare the mutation data for AppSync
    // Note: Subscription filtering is handled automatically by AppSync based on the channel name
    const mutationData = {
      mutation: 'Publish',
      variables: {
        name: channel,
        data: JSON.stringify({
          type: "OMNI_CHAT_MESSAGE",
          messageId: messageData.messageId,
          chatId: messageData.chatId,
          senderName: messageData.senderName,
          UserId: messageData.agentId,
          sender: messageData.sender,
          receiver: messageData.receiver,
          agentId: channel,
          messageText: messageData.text,
          messageStatus: messageData.messageStatus.toUpperCase(),
          messageType: messageData.messageType.toUpperCase(),
          replyId: messageData.replyId || null,
          attachmentKey: messageData.attachmentKey || null,
          attachmentSize: messageData.attachmentSize || null,
          timestamp: messageData.dateTime
        })
      }
    };
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('[sendMessage] Message published to AppSync successfully on channel:', channel);
  } catch (error) {
    console.error('[sendMessage] Error publishing message to AppSync:', error);
    // Don't throw error to avoid breaking the main flow
  }
};

// ---------------------------------------------------------------------------
// Message persistence (shared)
// ---------------------------------------------------------------------------

const insertOrUpdateMessage = async (conDB, messageData) => {
  try {
    const chatSQL = `INSERT INTO Chats (ChatId, LastMessageTimestamp)
                     VALUES (?, ?)
                     ON DUPLICATE KEY UPDATE
                     LastMessageTimestamp = VALUES(LastMessageTimestamp)`;

    const chatFields = [messageData.chatId, messageData.dateTime];
    await rds.getRecordFromRDS(conDB, chatSQL, chatFields);

    // Insert or update message
    const insertSQL = `INSERT INTO Messages (MessageId, ChatId, SenderId, RecieverId, MessageText, MessageType, ReplyToMessageId, AttachmentKey, AttachmentSize, CreatedAt)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON DUPLICATE KEY UPDATE
                         MessageText = VALUES(MessageText),
                         MessageType = VALUES(MessageType),
                         ReplyToMessageId = VALUES(ReplyToMessageId),
                         AttachmentKey = VALUES(AttachmentKey),
                         AttachmentSize = VALUES(AttachmentSize),
                         UpdatedAt = CURRENT_TIMESTAMP(6)`;

    const params = [
      messageData.messageId,
      messageData.chatId,
      messageData.sender,
      messageData.receiver,
      messageData.text,
      messageData.messageType,
      messageData.replyId || null,
      messageData.attachmentKey || null,
      messageData.attachmentSize || null,
      messageData.dateTime
    ];

    await rds.getRecordFromRDS(conDB, insertSQL, params);
  } catch (error) {
    console.log('[sendMessage] Error inserting/updating message:', { error, messageId: messageData.messageId });
    throw error;
  }
};

const deleteMessage = async (conDB, chatId, messageId) => {
  try {
    const deleteSQL = `DELETE FROM Messages WHERE ChatId = ? AND MessageId = ?`;
    const params = [chatId, messageId];

    await rds.getRecordFromRDS(conDB, deleteSQL, params);
  } catch (error) {
    console.log('[sendMessage] Error deleting message:', { error, chatId, messageId });
    throw error;
  }
};

function getMessageObject(event, senderName, agentId, date) {
  return {
    "senderName": senderName,
    "agentId": agentId,
    "sender": event.sender,
    "receiver": event.receiver,
    "text": event.text,
    "chatId": event.chatId,
    "messageId": event.messageId,
    "dateTime": date,
    "messageStatus": "Delivered",
    "messageType": event.messageType,
    "replyId": event.replyId,
    "attachmentKey": event.attachmentKey || null,
    "attachmentSize": event.attachmentSize || null
  };
}

// ---------------------------------------------------------------------------
// Direct chat interaction data (existing logic preserved)
// ---------------------------------------------------------------------------

const saveChatInteractionData = async (conDB, agentId, receiverId, messageData) => {
  try {
    // Update sender's participant record (no unread count for sender)
    const senderSQL = `INSERT INTO ChatParticipants (ChatId, UserId, LastReadTimestamp, UnreadCount)
                       VALUES (?, ?, ?, 0)
                       ON DUPLICATE KEY UPDATE LastReadTimestamp = VALUES(LastReadTimestamp)`;
    await rds.getRecordFromRDS(conDB, senderSQL, [messageData.chatId, agentId, messageData.dateTime]);

    // Update receiver's participant record (increment unread count by 1)
    const receiverSQL = `INSERT INTO ChatParticipants (ChatId, UserId, LastReadTimestamp, UnreadCount)
                         VALUES (?, ?, ?, 1)
                         ON DUPLICATE KEY UPDATE UnreadCount = UnreadCount + 1`;
    await rds.getRecordFromRDS(conDB, receiverSQL, [messageData.chatId, receiverId, messageData.dateTime]);
  } catch (error) {
    console.log("[sendMessage] Error saving interaction data:", { error, messageData });
    throw error;
  }
};

const getSenderName = async (conDB, senderId) => {
  try {
    const userSQL = `SELECT FirstName, LastName FROM Users WHERE UserId = ?`;
    const user = await rds.getRecordFromRDS(conDB, userSQL, [senderId]);
    return user.length ? `${user[0].FirstName} ${user[0].LastName}` : "Unknown";
  } catch (error) {
    console.log("[sendMessage] Error fetching sender name:", { error, senderId });
    return "Unknown";
  }
};