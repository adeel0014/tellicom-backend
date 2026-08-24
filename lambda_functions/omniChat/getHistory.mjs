import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');
const jwt = require("rds/node_modules/jsonwebtoken");

const IS_DELETED_FALSE = 0;

export const handler = async (event, context, callback) => {
    
console.log('[getHistory] Lambda invoked:', { event });
    let conDB;

    try {
        const UserId = event.headers.userid;
        const token = event.headers.bearer;
        const decoded = jwt.decode(token);
        const agentId =
            event.agentId ||
            event.headers.agentid ||
            event.requestContext?.authorizer?.agentId ||
            decoded?.agentId;
        const messageId = event.messageId;
        const limit = parseInt(event.limit);
        const chatIdParam = event.chatId;

        console.log('[getHistory] Params:', { UserId, agentId, messageId, limit, chatIdParam });

        conDB = await rds.createConnectionwithDB(UserId, true);
        console.log('[getHistory] DB connection established');

        // Determine flow: group chat (chatId provided) vs direct chat (participantIds)
        if (chatIdParam) {
            console.log('[getHistory] Group chat flow for chatId:', chatIdParam);
            const groupHistory = await fetchGroupChatHistory(conDB, chatIdParam, agentId, messageId, limit);
            console.log('[getHistory] Group history fetched:', groupHistory.length, 'messages');
            const timezone = await rds.getTimezone(conDB);
            await updateParticipantReadState(conDB, chatIdParam, agentId, timezone);
            await rds.endConnection(conDB);
            callback(null, groupHistory);
        } else {
            console.log('[getHistory] Direct chat flow');
            const result = await fetchDirectChatHistory(conDB, event, messageId, limit);
            console.log('[getHistory] Direct history fetched:', result.length, 'messages');
            await rds.endConnection(conDB);
            callback(null, result);
        }
    } catch (error) {
        console.error('[getHistory] Error in handler:', { error: error.message, stack: error.stack });
        if (conDB) {
            await rds.endConnection(conDB);
        }
        callback(null, { error: 'Failed to retrieve chat history' });
    }
};

// ---------------------------------------------------------------------------
// Direct chat flow (existing logic preserved exactly)
// ---------------------------------------------------------------------------

async function fetchDirectChatHistory(conDB, event, messageId, limit) {
    const participantId1 = event.participantId1;
    const participantId2 = event.participantId2;
    const chatId = participantId1 + "" + participantId2;
    const chatId2 = participantId2 + "" + participantId1;

    console.log('[getHistory] Direct chat IDs:', { chatId, chatId2 });

    const chatHistoryPrimary = await fetchChatHistory(conDB, chatId, messageId, limit);
    console.log('[getHistory] chatHistoryPrimary:', chatHistoryPrimary.length, 'messages');

    const chatHistorySecondary = await fetchChatHistory(conDB, chatId2, messageId, limit);
    console.log('[getHistory] chatHistorySecondary:', chatHistorySecondary.length, 'messages');

    if (chatHistoryPrimary.length > 0 || chatHistorySecondary.length > 0) {
        const history = chatHistoryPrimary.length > 0 ? chatHistoryPrimary : chatHistorySecondary;
        await attachReplyTargets(conDB, history);
        return history;
    }
    return [];
}

async function fetchChatHistory(conDB, chatId, messageId, limit) {
    try {
        let querySQL;
        let params;

        if (messageId != 'null') {
            querySQL = `
                SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                       M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                       U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                FROM Messages AS M
                LEFT JOIN Users AS U ON M.SenderId = U.UserId
                WHERE M.ChatId = ? AND M.CreatedAt < (
                    SELECT CreatedAt FROM Messages WHERE MessageId = ? LIMIT 1
                )
                ORDER BY M.CreatedAt DESC
                LIMIT ?`;
            params = [chatId, messageId, limit];
        } else {
            querySQL = `
                SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                       M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                       U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                FROM Messages AS M
                LEFT JOIN Users AS U ON M.SenderId = U.UserId
                WHERE M.ChatId = ?
                ORDER BY M.CreatedAt DESC
                LIMIT ?`;
            params = [chatId, limit];
        }

        const messages = await rds.getRecordFromRDS(conDB, querySQL, params);
        return messages.map(message => transformMessage(message));
    } catch (error) {
        console.error('[getHistory] Error querying direct chat history:', { error: error.message, chatId, messageId });
        throw error;
    }
}

// ---------------------------------------------------------------------------
// Group chat flow (new)
// ---------------------------------------------------------------------------

async function fetchGroupChatHistory(conDB, chatId, agentId, messageId, limit) {
    try {
        // Get the user's participant record to determine visibility
        const visibilityCutoff = await getVisibilityCutoff(conDB, chatId, agentId);
        console.log('[getHistory] Visibility cutoff:', { chatId, agentId, cutoff: visibilityCutoff });

        let querySQL;
        let params;

        if (messageId != 'null') {
            // Pagination: messages older than provided messageId
            if (visibilityCutoff) {
                // Removed/left user: only messages up to cutoff AND older than messageId
                querySQL = `
                    SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                           M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                           U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                    FROM Messages AS M
                    LEFT JOIN Users AS U ON M.SenderId = U.UserId
                    WHERE M.ChatId = ?
                      AND M.CreatedAt <= ?
                      AND M.CreatedAt < (SELECT CreatedAt FROM Messages WHERE MessageId = ? LIMIT 1)
                    ORDER BY M.CreatedAt DESC
                    LIMIT ?`;
                params = [chatId, visibilityCutoff, messageId, limit];
            } else {
                // Active user: full history, paginated
                querySQL = `
                    SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                           M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                           U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                    FROM Messages AS M
                    LEFT JOIN Users AS U ON M.SenderId = U.UserId
                    WHERE M.ChatId = ?
                      AND M.CreatedAt < (SELECT CreatedAt FROM Messages WHERE MessageId = ? LIMIT 1)
                    ORDER BY M.CreatedAt DESC
                    LIMIT ?`;
                params = [chatId, messageId, limit];
            }
        }
        // No pagination: latest messages
        else if (visibilityCutoff) {
            // Removed/left user: only messages up to cutoff
            querySQL = `
                SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                        M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                        U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                FROM Messages AS M
                LEFT JOIN Users AS U ON M.SenderId = U.UserId
                WHERE M.ChatId = ? AND M.CreatedAt <= ?
                ORDER BY M.CreatedAt DESC
                LIMIT ?`;
            params = [chatId, visibilityCutoff, limit];
        } else {
            // Active user: full history
            querySQL = `
                SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                        M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                        U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                FROM Messages AS M
                LEFT JOIN Users AS U ON M.SenderId = U.UserId
                WHERE M.ChatId = ?
                ORDER BY M.CreatedAt DESC
                LIMIT ?`;
            params = [chatId, limit];
        }

        const messages = await rds.getRecordFromRDS(conDB, querySQL, params);
        console.log('[getHistory] Group messages fetched from DB:', messages.length);
        const transformed = messages.map(message => transformMessage(message));
        await attachReplyTargets(conDB, transformed);
        return transformed;
    } catch (error) {
        console.error('[getHistory] Error querying group chat history:', { error: error.message, chatId, messageId });
        throw error;
    }
}

// ---------------------------------------------------------------------------
// Visibility helpers
// ---------------------------------------------------------------------------

async function getVisibilityCutoff(conDB, chatId, agentId) {
    if (!agentId) return null;

    const sql = `SELECT IsDeleted, LastReadTimestamp FROM ChatParticipants
                 WHERE ChatId = ? AND UserId = ? LIMIT 1`;
    const result = await rds.getRecordFromRDS(conDB, sql, [chatId, agentId]);

    if (!result?.length) {
        console.log('[getHistory] No participant record found, returning null cutoff');
        return null;
    }

    const participant = result[0];

    // Active user (or rejoined user): no cutoff, full history
    if (participant.IsDeleted === IS_DELETED_FALSE) {
        return null;
    }

    // Removed/left user: cutoff at LastReadTimestamp
    console.log('[getHistory] User is removed/left, cutoff at:', participant.LastReadTimestamp);
    return participant.LastReadTimestamp || null;
}

async function updateParticipantReadState(conDB, chatId, agentId, timezone) {
    if (!agentId) {
        console.log('[getHistory] agentId missing, skipping read state update');
        return;
    }

    try {
        // BEFORE state
        const beforeSql = `SELECT LastReadTimestamp, UnreadCount, IsDeleted
                           FROM ChatParticipants
                           WHERE ChatId = ?
                             AND UserId = ?`;

        const beforeResult = await rds.getRecordFromRDS(conDB, beforeSql, [chatId, agentId]);

        console.log('[getHistory] Before read state update:', {
            chatId,
            agentId,
            beforeResult
        });

        const currentTime = await rds.formatTimezone(timezone, Date.now());

        const sql = `UPDATE ChatParticipants
                     SET LastReadTimestamp = ?,
                         UnreadCount = 0
                     WHERE ChatId = ?
                       AND UserId = ?
                       AND IsDeleted = 0`;

        const updateResult = await rds.getRecordFromRDS(conDB, sql, [currentTime, chatId, agentId]);

        console.log('[getHistory] Update query result:', {
            chatId,
            agentId,
            currentTime,
            updateResult
        });

        // AFTER state
        const afterSql = `SELECT LastReadTimestamp, UnreadCount, IsDeleted
                          FROM ChatParticipants
                          WHERE ChatId = ?
                            AND UserId = ?`;

        const afterResult = await rds.getRecordFromRDS(conDB, afterSql, [chatId, agentId]);

        console.log('[getHistory] After read state update:', {
            chatId,
            agentId,
            afterResult
        });
    } catch (error) {
        console.error('[getHistory] Error updating participant read state:', {
            error: error.message,
            stack: error.stack,
            chatId,
            agentId
        });
    }
}

// ---------------------------------------------------------------------------
// Reply-target enrichment
// ---------------------------------------------------------------------------

/**
 * Attaches the full replied-to message (including its sender info) to every
 * message that is a reply. This lets the client render the quoted message even
 * when the original is outside the currently loaded page of messages (e.g. the
 * user replied to a message older than the latest 50).
 *
 * Each reply message gets a `replyMessage` field: the transformed target
 * message, or null when the target no longer exists (e.g. deleted).
 * Reactions are skipped because their `replyId` points at the reacted message
 * and is handled separately on the client.
 *
 * Mutates the provided messages in place.
 */
async function attachReplyTargets(conDB, messages) {
    if (!messages?.length) return;

    // Unique target ids for actual reply messages (exclude reactions).
    const replyIds = [...new Set(
        messages
            .filter(m => m.replyId && m.messageType !== 'reaction')
            .map(m => String(m.replyId))
    )];

    if (!replyIds.length) return;

    const targetMap = new Map();

    // Reuse targets already present in the current page to avoid extra queries.
    const loadedMap = new Map(messages.map(m => [String(m.messageId), m]));
    const missingIds = [];
    for (const id of replyIds) {
        if (loadedMap.has(id)) {
            targetMap.set(id, stripReplyMessage(loadedMap.get(id)));
        } else {
            missingIds.push(id);
        }
    }

    // Fetch targets that fall outside the current page from the DB.
    if (missingIds.length) {
        try {
            const placeholders = missingIds.map(() => '?').join(', ');
            const sql = `
                SELECT M.MessageId, M.ChatId, M.SenderId, M.RecieverId, M.MessageText, M.MessageType,
                       M.ReplyToMessageId, M.AttachmentKey, M.AttachmentSize, M.CreatedAt, M.UpdatedAt, M.MessageStatus,
                       U.FirstName AS SenderFirstName, U.LastName AS SenderLastName, U.UserName AS SenderUserName
                FROM Messages AS M
                LEFT JOIN Users AS U ON M.SenderId = U.UserId
                WHERE M.MessageId IN (${placeholders})`;
            const rows = await rds.getRecordFromRDS(conDB, sql, missingIds);
            for (const row of rows) {
                targetMap.set(String(row.MessageId), transformMessage(row));
            }
        } catch (error) {
            console.error('[getHistory] Error fetching reply targets:', { error: error.message, missingIds });
        }
    }

    // Attach the resolved target (or null) to each reply message.
    for (const m of messages) {
        if (m.replyId && m.messageType !== 'reaction') {
            m.replyMessage = targetMap.get(String(m.replyId)) || null;
        }
    }
}

/** Returns a shallow copy of a message without its nested replyMessage field. */
function stripReplyMessage(message) {
    const { replyMessage, ...rest } = message;
    return rest;
}

// ---------------------------------------------------------------------------
// Message transformation (shared by both flows)
// ---------------------------------------------------------------------------

function transformMessage(message) {
    const senderName = buildSenderName(message.SenderFirstName, message.SenderLastName, message.SenderUserName);
    return {
        messageId: message.MessageId,
        chatId: message.ChatId,
        sender: message.SenderId,
        senderName,
        receiver: message.RecieverId,
        text: message.MessageText,
        messageType: message.MessageType,
        replyId: message.ReplyToMessageId,
        attachmentKey: message.AttachmentKey,
        attachmentSize: message.AttachmentSize,
        dateTime: message.CreatedAt,
        messageStatus: message.MessageStatus
    };
}

function buildSenderName(firstName, lastName, userName) {
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
    return fullName || userName || null;
}