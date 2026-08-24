import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');
const Joi = require("rds/node_modules/joi");

const PAGE_SIZE = 50;
const IS_GROUP_TRUE = 1;
const IS_DELETED_FALSE = 0;

export const handler = async (event, context, callback) => {
  console.log('[getChatInteractions] Lambda invoked');
  console.log('[getChatInteractions] Query params:', event?.queryStringParameters);
  console.log('[getChatInteractions] Auth context:', event?.requestContext?.authorizer);

  try {
    event.queryStringParameters.agentId = event.requestContext.authorizer.agentId;
    const schema = Joi.object({
      userid: Joi.string().required(),
      agentId: Joi.string().required(),
      page: Joi.number().integer().min(1).default(1),
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.queryStringParameters, ...event.headers });
    if (error) {
      console.log('[getChatInteractions] Validation failed:', error.details);
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or headers provided.",
        error.details
      );
    }

    console.log('[getChatInteractions] Validated params:', { userid: value.userid, agentId: value.agentId, page: value.page });
    const chatInteractions = await fetchChatInteractions(value.userid, value.agentId, value.page);
    console.log('[getChatInteractions] Total interactions returned:', chatInteractions.length);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      chatInteractions.length ? "Chat interactions fetched successfully." : "No chat interactions found.",
      chatInteractions
    );
  } catch (error) {
    console.error('[getChatInteractions] Handler failed:', { error: error.message, stack: error.stack });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Failed to fetch chat interactions.",
      error
    );
  }
};

const fetchChatInteractions = async (userId, agentId, page) => {
  let conDB;
  try {
    const limit = PAGE_SIZE;
    const offset = (page - 1) * PAGE_SIZE;
    console.log('[getChatInteractions] Fetching interactions:', { userId, agentId, page, limit, offset });

    conDB = await rds.createConnectionwithDB(userId, true);
    console.log('[getChatInteractions] DB connection established');

    // Paginated chat IDs ordered by latest chat activity
    const paginatedChats = await getPaginatedChats(conDB, agentId, limit, offset);
    console.log('[getChatInteractions] Paginated chats count:', paginatedChats.length);

    if (!paginatedChats.length) {
      await rds.endConnection(conDB);
      console.log('[getChatInteractions] No chats found, returning empty');
      return [];
    }

    const allChatIds = paginatedChats.map(c => c.ChatId);
    console.log('[getChatInteractions] All chat IDs:', allChatIds);

    // Separate group chats from direct chats
    const groupChatIds = await getGroupChatIds(conDB, allChatIds);
    const directChatIds = allChatIds.filter(id => !groupChatIds.includes(id));
    console.log('[getChatInteractions] Group chats:', groupChatIds.length, '| Direct chats:', directChatIds.length);

    // Fetch direct chats using existing logic
    console.log('[getChatInteractions] Fetching direct chat interactions');
    const directInteractions = await fetchDirectChatInteractions(conDB, agentId, directChatIds);
    console.log('[getChatInteractions] Direct interactions fetched:', directInteractions.length);

    // Fetch group chats using batched queries
    console.log('[getChatInteractions] Fetching group chat interactions (batched)');
    const groupInteractions = await fetchGroupChatInteractionsBatched(conDB, agentId, groupChatIds);
    console.log('[getChatInteractions] Group interactions fetched:', groupInteractions.length);

    await rds.endConnection(conDB);
    conDB = null;
    console.log('[getChatInteractions] DB connection closed');

    // Merge and sort by last message timestamp descending
    const merged = [...directInteractions, ...groupInteractions];
    merged.sort((a, b) => {
      const timeA = a.LastMessageTime ? new Date(a.LastMessageTime).getTime() : 0;
      const timeB = b.LastMessageTime ? new Date(b.LastMessageTime).getTime() : 0;
      return timeB - timeA;
    });

    console.log('[getChatInteractions] Merged and sorted interactions:', merged.length);
    return merged;
  } catch (error) {
    console.error('[getChatInteractions] Error in fetchChatInteractions:', { error: error.message, userId, agentId, page });
    if (conDB) await rds.endConnection(conDB);
    throw error;
  }
};

// ---------------------------------------------------------------------------
// Pagination — ordered by latest chat activity
// ---------------------------------------------------------------------------

const getPaginatedChats = async (conDB, agentId, limit, offset) => {
  console.log('[getChatInteractions] Running pagination query');
  const sql = `SELECT CP.ChatId
               FROM ChatParticipants AS CP
               INNER JOIN Chats AS C ON CP.ChatId = C.ChatId
               WHERE CP.UserId = ?
               ORDER BY C.LastMessageTimestamp DESC
               LIMIT ? OFFSET ?`;
  const result = await rds.getRecordFromRDS(conDB, sql, [agentId, limit, offset]);
  return result?.length ? result : [];
};

// ---------------------------------------------------------------------------
// Group identification
// ---------------------------------------------------------------------------

const getGroupChatIds = async (conDB, chatIds) => {
  if (!chatIds.length) return [];
  console.log('[getChatInteractions] Identifying group chats from:', chatIds.length, 'chat IDs');
  const placeholders = chatIds.map(() => '?').join(',');
  const sql = `SELECT ChatId FROM Chats WHERE ChatId IN (${placeholders}) AND IsGroup = ?`;
  const result = await rds.getRecordFromRDS(conDB, sql, [...chatIds, IS_GROUP_TRUE]);
  return result?.length ? result.map(r => r.ChatId) : [];
};

// ---------------------------------------------------------------------------
// Direct chat interactions (existing logic preserved exactly)
// ---------------------------------------------------------------------------

const fetchDirectChatInteractions = async (conDB, agentId, directChatIds) => {
  if (!directChatIds.length) return [];

  const participantSQL = `
    SELECT
      CP.UserId AS ParticipantId,
      CP.ChatId,
      U.FirstName,
      U.LastName,
      U.UserName,
      CP_Self.UnreadCount AS UnreadCount,
      M.CreatedAt AS LastMessageTime,
      M.MessageText AS LastMessageText,
      M.SenderId,
      M.RecieverId
    FROM ChatParticipants AS CP
    INNER JOIN Users AS U ON CP.UserId = U.UserId
    LEFT JOIN Messages AS M ON CP.ChatId = M.ChatId AND M.CreatedAt = (
      SELECT MAX(CreatedAt) FROM Messages WHERE ChatId = CP.ChatId
    )
    LEFT JOIN ChatParticipants AS CP_Self ON CP.ChatId = CP_Self.ChatId AND CP_Self.UserId = ?
    WHERE CP.ChatId IN (?) AND CP.UserId != ?
    ORDER BY CP.LastReadTimestamp DESC`;

  const result = await rds.getRecordFromRDS(conDB, participantSQL, [agentId, directChatIds, agentId]);
  return result?.length ? result : [];
};

// ---------------------------------------------------------------------------
// Group chat interactions — batched queries
// ---------------------------------------------------------------------------

const fetchGroupChatInteractionsBatched = async (conDB, agentId, groupChatIds) => {
  if (!groupChatIds.length) return [];

  // Batch 1: All group metadata
  console.log('[getChatInteractions] Batch 1: Fetching group metadata');
  const groupInfoMap = await batchGetGroupInfo(conDB, groupChatIds);
  console.log('[getChatInteractions] Group metadata fetched:', Object.keys(groupInfoMap).length);

  // Batch 2: Current user's participant records for all groups
  console.log('[getChatInteractions] Batch 2: Fetching self participant records');
  const selfParticipantMap = await batchGetSelfParticipants(conDB, groupChatIds, agentId);
  console.log('[getChatInteractions] Self participant records fetched:', Object.keys(selfParticipantMap).length);

  // Batch 3: Latest messages for all groups
  console.log('[getChatInteractions] Batch 3: Fetching latest messages');
  const latestMessageMap = await batchGetLatestMessages(conDB, groupChatIds);
  console.log('[getChatInteractions] Latest messages fetched:', Object.keys(latestMessageMap).length);

  // Batch 4: All active participants for all groups (excluding current user)
  console.log('[getChatInteractions] Batch 4: Fetching active participants');
  const participantsMap = await batchGetActiveParticipants(conDB, groupChatIds, agentId);
  console.log('[getChatInteractions] Active participants fetched for groups:', Object.keys(participantsMap).length);

  // Batch 5: Unread counts for active groups
  const activeGroupIds = groupChatIds.filter(id => {
    const self = selfParticipantMap[id];
    return self && self.IsDeleted === IS_DELETED_FALSE;
  });
  console.log('[getChatInteractions] Batch 5: Calculating unread counts for active groups:', activeGroupIds.length);
  const unreadCountMap = await batchCalculateUnreadCounts(conDB, activeGroupIds, agentId, selfParticipantMap);
  console.log('[getChatInteractions] Unread counts calculated:', unreadCountMap);

  // Batch 6: For removed users, get latest message before their LastReadTimestamp
  const removedGroupIds = groupChatIds.filter(id => {
    const self = selfParticipantMap[id];
    return self && self.IsDeleted !== IS_DELETED_FALSE;
  });
  console.log('[getChatInteractions] Batch 6: Fetching frozen messages for removed groups:', removedGroupIds.length);
  const frozenMessageMap = await batchGetFrozenMessages(conDB, removedGroupIds, selfParticipantMap);
  console.log('[getChatInteractions] Frozen messages fetched:', Object.keys(frozenMessageMap).length);

  // Batch 7: Sender names for last messages
  const allSenderIds = collectSenderIds(groupChatIds, latestMessageMap, frozenMessageMap, activeGroupIds, removedGroupIds);
  console.log('[getChatInteractions] Batch 7: Fetching sender names for:', allSenderIds.length, 'senders');
  const senderNameMap = await batchGetUserNames(conDB, allSenderIds);
  console.log('[getChatInteractions] Sender names fetched:', Object.keys(senderNameMap).length);

  // Assemble response objects
  console.log('[getChatInteractions] Assembling group interaction objects');
  const assembled = groupChatIds.map(chatId => {
    const groupInfo = groupInfoMap[chatId];
    if (!groupInfo) return null;

    const selfParticipant = selfParticipantMap[chatId] || null;
    const isCurrentUserActive = selfParticipant ? selfParticipant.IsDeleted === IS_DELETED_FALSE : false;

    let lastMessage;
    let unreadCount;

    if (isCurrentUserActive) {
      lastMessage = latestMessageMap[chatId] || null;
      unreadCount = unreadCountMap[chatId] || 0;
    } else {
      lastMessage = frozenMessageMap[chatId] || null;
      unreadCount = selfParticipant ? (selfParticipant.UnreadCount || 0) : 0;
    }

    const senderId = lastMessage?.SenderId || null;
    const senderName = senderId ? (senderNameMap[senderId] || null) : null;

    return {
      ChatId: chatId,
      IsGroup: IS_GROUP_TRUE,
      GroupName: groupInfo.GroupName,
      UnreadCount: unreadCount,
      LastMessageTime: lastMessage?.CreatedAt || null,
      LastMessageText: lastMessage?.MessageText || null,
      LastMessageSenderName: senderName,
      SenderId: senderId,
      RecieverId: null,
      IsCurrentUserActive: isCurrentUserActive,
      Participants: participantsMap[chatId] || []
    };
  }).filter(Boolean);

  console.log('[getChatInteractions] Group interactions assembled:', assembled.length);
  return assembled;
};

// ---------------------------------------------------------------------------
// Batch DB helpers
// ---------------------------------------------------------------------------

const batchGetGroupInfo = async (conDB, chatIds) => {
  const placeholders = chatIds.map(() => '?').join(',');
  const sql = `SELECT ChatId, GroupName, CreatedBy FROM Chats WHERE ChatId IN (${placeholders}) AND IsGroup = ?`;
  const rows = await rds.getRecordFromRDS(conDB, sql, [...chatIds, IS_GROUP_TRUE]);
  const map = {};
  if (rows?.length) {
    rows.forEach(r => { map[r.ChatId] = r; });
  }
  return map;
};

const batchGetSelfParticipants = async (conDB, chatIds, agentId) => {
  const placeholders = chatIds.map(() => '?').join(',');
  const sql = `SELECT ChatId, UserId, IsDeleted, LastReadTimestamp, UnreadCount
               FROM ChatParticipants
               WHERE ChatId IN (${placeholders}) AND UserId = ?`;
  const rows = await rds.getRecordFromRDS(conDB, sql, [...chatIds, agentId]);
  const map = {};
  if (rows?.length) {
    rows.forEach(r => { map[r.ChatId] = r; });
  }
  return map;
};

const batchGetLatestMessages = async (conDB, chatIds) => {
  if (!chatIds.length) return {};
  const placeholders = chatIds.map(() => '?').join(',');
  const sql = `SELECT M.ChatId, M.MessageText, M.CreatedAt, M.SenderId
               FROM Messages AS M
               INNER JOIN (
                 SELECT ChatId, MAX(CreatedAt) AS MaxCreatedAt
                 FROM Messages
                 WHERE ChatId IN (${placeholders})
                 GROUP BY ChatId
               ) AS Latest ON M.ChatId = Latest.ChatId AND M.CreatedAt = Latest.MaxCreatedAt
               WHERE M.ChatId IN (${placeholders})
               ORDER BY M.CreatedAt DESC, M.MessageId DESC`;
  const rows = await rds.getRecordFromRDS(conDB, sql, [...chatIds, ...chatIds]);
  const map = {};
  if (rows?.length) {
    rows.forEach(r => {
      if (!map[r.ChatId]) {
        map[r.ChatId] = r;
      }
    });
  }
  return map;
};

const batchCalculateUnreadCounts = async (conDB, activeGroupIds, agentId, selfParticipantMap) => {
  const map = {};
  if (!activeGroupIds.length) return map;

  const queries = [];
  const params = [];

  for (const chatId of activeGroupIds) {
    const self = selfParticipantMap[chatId];
    if (!self?.LastReadTimestamp) {
      queries.push(`SELECT ? AS ChatId, COUNT(*) AS cnt FROM Messages WHERE ChatId = ? AND SenderId != ?`);
      params.push(chatId, chatId, agentId);
    }
    else {
      queries.push(`SELECT ? AS ChatId, COUNT(*) AS cnt FROM Messages WHERE ChatId = ? AND CreatedAt > ? AND SenderId != ?`);
      params.push(chatId, chatId, self.LastReadTimestamp, agentId);
    }
  }

  if (!queries.length) return map;

  const sql = queries.join(' UNION ALL ');
  const rows = await rds.getRecordFromRDS(conDB, sql, params);
  if (rows?.length) {
    rows.forEach(r => { map[r.ChatId] = r.cnt || 0; });
  }
  return map;
};

const batchGetFrozenMessages = async (conDB, removedGroupIds, selfParticipantMap) => {
  const map = {};
  if (!removedGroupIds.length) return map;

  const queries = [];
  const params = [];

  for (const chatId of removedGroupIds) {
    const self = selfParticipantMap[chatId];
    if (!self?.LastReadTimestamp) continue;
    queries.push(`(SELECT ChatId, MessageText, CreatedAt, SenderId FROM Messages WHERE ChatId = ? AND CreatedAt <= ? ORDER BY CreatedAt DESC, MessageId DESC LIMIT 1)`);
    params.push(chatId, self.LastReadTimestamp);
  }

  if (!queries.length) return map;

  const sql = queries.join(' UNION ALL ');
  const rows = await rds.getRecordFromRDS(conDB, sql, params);
  if (rows?.length) {
    rows.forEach(r => {
      if (r.ChatId && !map[r.ChatId]) {
        map[r.ChatId] = r;
      }
    });
  }
  return map;
};

const batchGetActiveParticipants = async (conDB, chatIds, excludeUserId) => {
  if (!chatIds.length) return {};
  const placeholders = chatIds.map(() => '?').join(',');
  const sql = `SELECT CP.ChatId, CP.UserId, U.FirstName, U.LastName, U.UserName
               FROM ChatParticipants AS CP
               INNER JOIN Users AS U ON CP.UserId = U.UserId
               WHERE CP.ChatId IN (${placeholders}) AND CP.IsDeleted = ? AND CP.UserId != ?`;
  const rows = await rds.getRecordFromRDS(conDB, sql, [...chatIds, IS_DELETED_FALSE, excludeUserId]);
  const map = {};
  if (rows?.length) {
    rows.forEach(r => {
      if (!map[r.ChatId]) map[r.ChatId] = [];
      map[r.ChatId].push({
        UserId: r.UserId,
        FirstName: r.FirstName,
        LastName: r.LastName,
        UserName: r.UserName
      });
    });
  }
  return map;
};

const batchGetUserNames = async (conDB, userIds) => {
  const map = {};
  if (!userIds.length) return map;
  const uniqueIds = [...new Set(userIds)];
  const placeholders = uniqueIds.map(() => '?').join(',');
  const sql = `SELECT UserId, FirstName, LastName, UserName FROM Users WHERE UserId IN (${placeholders})`;
  const rows = await rds.getRecordFromRDS(conDB, sql, uniqueIds);
  if (rows?.length) {
    rows.forEach(r => {
      const fullName = [r.FirstName, r.LastName].filter(Boolean).join(' ').trim();
      map[r.UserId] = fullName || r.UserName || null;
    });
  }
  return map;
};

const collectSenderIds = (groupChatIds, latestMessageMap, frozenMessageMap, activeGroupIds, removedGroupIds) => {
  const senderIds = [];
  activeGroupIds.forEach(id => {
    const msg = latestMessageMap[id];
    if (msg?.SenderId) senderIds.push(msg.SenderId);
  });
  removedGroupIds.forEach(id => {
    const msg = frozenMessageMap[id];
    if (msg?.SenderId) senderIds.push(msg.SenderId);
  });
  return senderIds;
};