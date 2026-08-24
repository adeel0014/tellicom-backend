import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');
const Joi = require('rds/node_modules/joi');
const jwt = require("rds/node_modules/jsonwebtoken");

// Constants
const IS_GROUP_TRUE = 1;
const IS_DELETED_FALSE = 0;
const IS_DELETED_TRUE = 1;
const MIN_ACTIVE_PARTICIPANTS = 2;
const MAX_ACTIVE_PARTICIPANTS = 20;
const MAX_GROUPS_PER_USER = 20;
const DEFAULT_UNREAD_COUNT = 0;
const SYSTEM_MESSAGE_TYPE = 'event';
const MESSAGE_STATUS_DELIVERED = 'Delivered';

// Action constants
const ACTION_ADD = 'ADD_PARTICIPANTS';
const ACTION_REMOVE = 'REMOVE_PARTICIPANTS';
const ACTION_LEAVE = 'LEAVE_GROUP';
const VALID_ACTIONS = [ACTION_ADD, ACTION_REMOVE, ACTION_LEAVE];

// AppSync event types
const APPSYNC_TYPE_ADD = 'OMNI_CHAT_PARTICIPANTS_ADDED';
const APPSYNC_TYPE_REMOVE = 'OMNI_CHAT_PARTICIPANTS_REMOVED';
const APPSYNC_TYPE_LEAVE = 'OMNI_CHAT_PARTICIPANT_LEFT';

const schemaAdd = Joi.object({
  userid: Joi.string().required(),
  action: Joi.string().valid(ACTION_ADD).required(),
  participants: Joi.array().items(Joi.string().trim().min(1)).min(1).required()
}).unknown(true);

const schemaRemove = Joi.object({
  userid: Joi.string().required(),
  action: Joi.string().valid(ACTION_REMOVE).required(),
  participants: Joi.array().items(Joi.string().trim().min(1)).min(1).required()
}).unknown(true);

const schemaLeave = Joi.object({
  userid: Joi.string().required(),
  action: Joi.string().valid(ACTION_LEAVE).required()
}).unknown(true);

export const handler = async (event, context, callback) => {
  console.log('[manageParticipants] Lambda invoked');
  console.log('[manageParticipants] Raw event body:', event?.body);
  console.log('[manageParticipants] Path parameters:', event?.pathParameters);
  console.log('[manageParticipants] Auth context:', event?.requestContext?.authorizer);

  let conDB;

  try {
    console.log('[manageParticipants] Running pre-validations');
    const preValidation = runPreValidations(event, callback);
    if (preValidation.failed) {
      console.log('[manageParticipants] Pre-validation failed');
      return;
    }
    console.log('[manageParticipants] Pre-validations passed');

    const { agentId, userid, chatId, action, participants } = preValidation.data;
    console.log('[manageParticipants] Extracted data:', { agentId, userid, chatId, action, participants });

    conDB = await rds.createConnectionwithDB(userid, true);
    const timezone = await rds.getTimezone(conDB);
    const timestamp = await rds.formatTimezone(timezone, Date.now());
    console.log('[manageParticipants] DB connected, timezone resolved:', { timezone, timestamp });

    console.log('[manageParticipants] Running DB validations');
    const dbValidation = await runDbValidations(conDB, callback, { chatId, agentId, action, participants });
    if (dbValidation?.failed) {
      console.log('[manageParticipants] DB validation failed');
      return;
    }
    console.log('[manageParticipants] DB validations passed');

    const result = await executeAction(conDB, {
      action,
      chatId,
      agentId,
      participants,
      timestamp,
      activeCount: dbValidation.activeCount
    });

    console.log('[manageParticipants] Publishing AppSync events');
    let groupMeta = {};
    if (action === ACTION_ADD) {
      const groupInfo = await findGroupByChatId(conDB, chatId);
      const allActiveParticipants = await getAllActiveParticipantsWithNames(conDB, chatId);
      groupMeta = { groupName: groupInfo?.GroupName, allParticipants: allActiveParticipants };
    }
    await publishAppSyncEvents({ action, chatId, agentId, participants: result.affectedParticipants, timestamp, groupMeta });
    console.log('[manageParticipants] AppSync events published successfully');

    console.log('[manageParticipants] Returning success response');
    buildSuccessResponse(callback, {
      chatId,
      action,
      participants: result.affectedParticipants,
      updatedBy: agentId,
      updatedAt: timestamp
    });
    return;
  } catch (error) {
    console.error('[manageParticipants] Handler failed:', { error: error.message, stack: error.stack });
    buildErrorResponse(callback, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, 'Internal server error.');
    return;
  } finally {
    await safeCloseConnection(conDB);
  }
};

// ---------------------------------------------------------------------------
// Orchestration helpers
// ---------------------------------------------------------------------------

const runPreValidations = (event, callback) => {
  const agentId = getAuthenticatedAgentId(event);
  if (!agentId) {
    console.log('[manageParticipants] Auth failed: agentId missing');
    buildErrorResponse(callback, rds.apiResponseCodes.UNAUTHORIZED_401, 'Unauthorized: agent identity is missing.');
    return { failed: true };
  }

  const chatId = event?.pathParameters?.chatId;
  if (!chatId || chatId.trim().length === 0) {
    console.log('[manageParticipants] chatId path parameter missing');
    buildErrorResponse(callback, rds.apiResponseCodes.BAD_REQUEST_400, 'chatId path parameter is required.');
    return { failed: true };
  }

  const requestBody = parseRequestBody(event.body);
  if (!requestBody) {
    console.log('[manageParticipants] Request body missing or invalid JSON');
    buildErrorResponse(callback, rds.apiResponseCodes.BAD_REQUEST_400, 'Request body is missing or invalid JSON.');
    return { failed: true };
  }
  console.log('[manageParticipants] Parsed request body:', requestBody);

  const action = requestBody.action;
  if (!action || !VALID_ACTIONS.includes(action)) {
    console.log('[manageParticipants] Invalid action:', action);
    buildErrorResponse(callback, rds.apiResponseCodes.BAD_REQUEST_400, `action must be one of: ${VALID_ACTIONS.join(', ')}`);
    return { failed: true };
  }

  const joiSchema = getSchemaForAction(action);
  const { error, value } = joiSchema.validate({ ...requestBody, ...event.headers });
  if (error) {
    console.log('[manageParticipants] Joi validation failed:', error.details);
    buildValidationErrorResponse(callback, error.details);
    return { failed: true };
  }
  console.log('[manageParticipants] Joi validation successful');

  const participants = value.participants || [];

  if (action !== ACTION_LEAVE) {
    const duplicateCheck = checkDuplicateParticipants(participants);
    if (!duplicateCheck.valid) {
      console.log('[manageParticipants] Duplicate participants detected');
      buildErrorResponse(callback, rds.apiResponseCodes.BAD_REQUEST_400, duplicateCheck.message);
      return { failed: true };
    }
  }

  return { data: { agentId, userid: value.userid, chatId, action, participants } };
};

const runDbValidations = async (conDB, callback, { chatId, agentId, action, participants }) => {
  const group = await findGroupByChatId(conDB, chatId);
  if (!group) {
    console.log('[manageParticipants] Group not found:', chatId);
    buildErrorResponse(callback, rds.apiResponseCodes.NOT_FOUND_404, 'Group chat not found.');
    return { failed: true };
  }
  console.log('[manageParticipants] Group found:', group);

  const isActorActive = await isActiveParticipant(conDB, chatId, agentId);
  if (!isActorActive) {
    console.log('[manageParticipants] Actor is not an active participant:', agentId);
    buildErrorResponse(callback, rds.apiResponseCodes.FORBIDDEN_403, 'You are not an active participant of this group.');
    return { failed: true };
  }
  console.log('[manageParticipants] Actor is active participant');

  const activeCount = await getActiveParticipantCount(conDB, chatId);
  console.log('[manageParticipants] Current active participant count:', activeCount);

  if (action === ACTION_ADD) {
    return await validateAddParticipants(conDB, callback, { chatId, participants, activeCount });
  }
  if (action === ACTION_REMOVE) {
    return await validateRemoveParticipants(conDB, callback, { chatId, agentId, participants, activeCount });
  }
  return validateLeaveGroup(callback, { agentId, activeCount });
};

const validateAddParticipants = async (conDB, callback, { chatId, participants, activeCount }) => {
  const newTotal = activeCount + participants.length;
  if (newTotal > MAX_ACTIVE_PARTICIPANTS) {
    console.log('[manageParticipants] Adding would exceed max participants:', { activeCount, adding: participants.length, max: MAX_ACTIVE_PARTICIPANTS });
    buildErrorResponse(callback, rds.apiResponseCodes.FORBIDDEN_403, `Adding participants would exceed the maximum of ${MAX_ACTIVE_PARTICIPANTS} active participants.`);
    return { failed: true };
  }

  const alreadyActive = await findAlreadyActiveParticipants(conDB, chatId, participants);
  if (alreadyActive.length > 0) {
    console.log('[manageParticipants] Some participants are already active:', alreadyActive);
    buildErrorResponse(callback, rds.apiResponseCodes.CONFLICT_409, 'One or more participants are already active members.', { alreadyActive });
    return { failed: true };
  }

  const overLimitUsers = await findUsersExceedingGroupLimit(conDB, participants);
  if (overLimitUsers.length > 0) {
    console.log('[manageParticipants] Users exceeding group limit:', overLimitUsers);
    buildErrorResponse(callback, rds.apiResponseCodes.FORBIDDEN_403, `One or more participants have reached the maximum of ${MAX_GROUPS_PER_USER} active group chats.`, { usersAtLimit: overLimitUsers });
    return { failed: true };
  }

  return { activeCount };
};

const validateRemoveParticipants = async (conDB, callback, { chatId, agentId, participants, activeCount }) => {
  if (participants.includes(agentId)) {
    console.log('[manageParticipants] Actor trying to remove self via REMOVE_PARTICIPANTS');
    buildErrorResponse(callback, rds.apiResponseCodes.BAD_REQUEST_400, 'Cannot remove yourself using REMOVE_PARTICIPANTS. Use LEAVE_GROUP instead.');
    return { failed: true };
  }

  const inactiveUsers = await findInactiveParticipants(conDB, chatId, participants);
  if (inactiveUsers.length > 0) {
    console.log('[manageParticipants] Some participants are not active:', inactiveUsers);
    buildErrorResponse(callback, rds.apiResponseCodes.BAD_REQUEST_400, 'One or more participants are not active members of this group.', { inactiveUsers });
    return { failed: true };
  }

  const remainingCount = activeCount - participants.length;
  if (remainingCount < MIN_ACTIVE_PARTICIPANTS) {
    console.log('[manageParticipants] Removing would reduce below minimum:', { activeCount, removing: participants.length });
    buildErrorResponse(callback, rds.apiResponseCodes.FORBIDDEN_403, `A group must contain at least ${MIN_ACTIVE_PARTICIPANTS} active participants.`);
    return { failed: true };
  }

  return { activeCount };
};

const validateLeaveGroup = (callback, { agentId, activeCount }) => {
  const remainingCount = activeCount - 1;
  if (remainingCount < MIN_ACTIVE_PARTICIPANTS) {
    console.log('[manageParticipants] Leaving would reduce below minimum:', { activeCount, agentId });
    buildErrorResponse(callback, rds.apiResponseCodes.FORBIDDEN_403, `A group must contain at least ${MIN_ACTIVE_PARTICIPANTS} active participants.`);
    return { failed: true };
  }
  return { activeCount };
};

// ---------------------------------------------------------------------------
// Action execution
// ---------------------------------------------------------------------------

const executeAction = async (conDB, { action, chatId, agentId, participants, timestamp, activeCount }) => {
  console.log('[manageParticipants] Starting DB transaction');
  await conDB.promise().beginTransaction();
  console.log('[manageParticipants] DB transaction started');

  try {
    let affectedParticipants;

    if (action === ACTION_ADD) {
      affectedParticipants = await executeAddParticipants(conDB, { chatId, participants });
    } else if (action === ACTION_REMOVE) {
      affectedParticipants = await executeRemoveParticipants(conDB, { chatId, agentId, participants, timestamp });
    } else {
      affectedParticipants = await executeLeaveGroup(conDB, { chatId, agentId, timestamp });
    }

    await updateLastMessageTimestamp(conDB, chatId, timestamp);
    await insertEventMessage(conDB, { chatId, agentId, action, affectedParticipants, timestamp });
    await updateParticipantLastReadTimestamp(conDB, chatId, agentId, timestamp);

    console.log('[manageParticipants] Committing DB transaction');
    await conDB.promise().commit();
    console.log('[manageParticipants] DB transaction committed successfully');

    return { affectedParticipants };
  } catch (dbError) {
    console.error('[manageParticipants] Transaction failed. Rolling back.', { error: dbError.message, stack: dbError.stack });
    await conDB.promise().rollback();
    console.log('[manageParticipants] DB transaction rolled back');
    throw dbError;
  }
};

const executeAddParticipants = async (conDB, { chatId, participants }) => {
  console.log('[manageParticipants] Adding participants:', participants);
  const affectedParticipants = [];

  for (const userId of participants) {
    const existing = await getParticipantRow(conDB, chatId, userId);
    if (existing) {
      console.log('[manageParticipants] Reactivating existing participant:', userId);
      await reactivateParticipant(conDB, chatId, userId);
    } else {
      console.log('[manageParticipants] Inserting new participant:', userId);
      await insertParticipant(conDB, chatId, userId);
    }
    const name = await getUserName(conDB, userId);
    affectedParticipants.push({ agentId: userId, name });
  }

  console.log('[manageParticipants] Participants added successfully');
  return affectedParticipants;
};

const executeRemoveParticipants = async (conDB, { chatId, agentId, participants, timestamp }) => {
  console.log('[manageParticipants] Removing participants:', participants);
  const affectedParticipants = [];

  for (const userId of participants) {
    await softDeleteParticipant(conDB, chatId, userId, timestamp);
    const name = await getUserName(conDB, userId);
    affectedParticipants.push({ agentId: userId, name });
  }

  console.log('[manageParticipants] Participants removed successfully');
  return affectedParticipants;
};

const executeLeaveGroup = async (conDB, { chatId, agentId, timestamp }) => {
  console.log('[manageParticipants] Agent leaving group:', agentId);
  await softDeleteParticipant(conDB, chatId, agentId, timestamp);
  console.log('[manageParticipants] Agent left group successfully');
  return [{ agentId }];
};

// ---------------------------------------------------------------------------
// DB query helpers
// ---------------------------------------------------------------------------

const findGroupByChatId = async (conDB, chatId) => {
  const sql = `SELECT ChatId, GroupName, CreatedBy FROM Chats WHERE ChatId = ? AND IsGroup = ? LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId, IS_GROUP_TRUE]);
  return result?.length > 0 ? result[0] : null;
};

const getAllActiveParticipantsWithNames = async (conDB, chatId) => {
  const sql = `SELECT CP.UserId, U.FirstName, U.LastName
               FROM ChatParticipants AS CP
               INNER JOIN Users AS U ON CP.UserId = U.UserId
               WHERE CP.ChatId = ? AND CP.IsDeleted = ?`;
  const rows = await rds.getRecordFromRDS(conDB, sql, [chatId, IS_DELETED_FALSE]);
  if (!rows?.length) return [];
  return rows.map(r => ({
    agentId: r.UserId,
    name: [r.FirstName, r.LastName].filter(Boolean).join(' ').trim() || 'Unknown'
  }));
};

const isActiveParticipant = async (conDB, chatId, userId) => {
  const sql = `SELECT UserId FROM ChatParticipants WHERE ChatId = ? AND UserId = ? AND IsDeleted = ? LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId, userId, IS_DELETED_FALSE]);
  return result?.length > 0;
};

const getActiveParticipantCount = async (conDB, chatId) => {
  const sql = `SELECT COUNT(*) AS cnt FROM ChatParticipants WHERE ChatId = ? AND IsDeleted = ?`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId, IS_DELETED_FALSE]);
  return result?.[0]?.cnt || 0;
};

const findAlreadyActiveParticipants = async (conDB, chatId, userIds) => {
  if (!userIds.length) return [];
  const placeholders = userIds.map(() => '?').join(',');
  const sql = `SELECT UserId FROM ChatParticipants WHERE ChatId = ? AND UserId IN (${placeholders}) AND IsDeleted = ?`;
  const params = [chatId, ...userIds, IS_DELETED_FALSE];
  const rows = await rds.getRecordFromRDS(conDB, sql, params);
  return rows?.length ? rows.map(r => r.UserId) : [];
};

const findInactiveParticipants = async (conDB, chatId, userIds) => {
  const activeUsers = await findAlreadyActiveParticipants(conDB, chatId, userIds);
  return userIds.filter(id => !activeUsers.includes(id));
};

const findUsersExceedingGroupLimit = async (conDB, userIds) => {
  if (!userIds.length) return [];
  const placeholders = userIds.map(() => '?').join(',');
  const sql = `SELECT cp.UserId, COUNT(*) AS GroupCount
               FROM ChatParticipants cp
               INNER JOIN Chats c ON c.ChatId = cp.ChatId
               WHERE cp.UserId IN (${placeholders})
                 AND c.IsGroup = ?
                 AND cp.IsDeleted = ?
               GROUP BY cp.UserId
               HAVING GroupCount >= ?`;
  const params = [...userIds, IS_GROUP_TRUE, IS_DELETED_FALSE, MAX_GROUPS_PER_USER];
  const rows = await rds.getRecordFromRDS(conDB, sql, params);
  return rows?.length ? rows.map(r => r.UserId) : [];
};

const getParticipantRow = async (conDB, chatId, userId) => {
  const sql = `SELECT UserId, IsDeleted FROM ChatParticipants WHERE ChatId = ? AND UserId = ? LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId, userId]);
  return result?.length > 0 ? result[0] : null;
};

const reactivateParticipant = async (conDB, chatId, userId) => {
  const sql = `UPDATE ChatParticipants SET IsDeleted = ?, UnreadCount = ? WHERE ChatId = ? AND UserId = ?`;
  await rds.getRecordFromRDS(conDB, sql, [IS_DELETED_FALSE, DEFAULT_UNREAD_COUNT, chatId, userId]);
};

const insertParticipant = async (conDB, chatId, userId) => {
  const sql = `INSERT INTO ChatParticipants (ChatId, UserId, LastReadTimestamp, UnreadCount, IsDeleted) VALUES (?, ?, ?, ?, ?)`;
  await rds.getRecordFromRDS(conDB, sql, [chatId, userId, null, DEFAULT_UNREAD_COUNT, IS_DELETED_FALSE]);
};

const softDeleteParticipant = async (conDB, chatId, userId, timestamp) => {
  const sql = `UPDATE ChatParticipants SET IsDeleted = ?, LastReadTimestamp = ? WHERE ChatId = ? AND UserId = ?`;
  await rds.getRecordFromRDS(conDB, sql, [IS_DELETED_TRUE, timestamp, chatId, userId]);
};

const updateLastMessageTimestamp = async (conDB, chatId, timestamp) => {
  const sql = `UPDATE Chats SET LastMessageTimestamp = ? WHERE ChatId = ?`;
  await rds.getRecordFromRDS(conDB, sql, [timestamp, chatId]);
};

const updateParticipantLastReadTimestamp = async (conDB, chatId, userId, timestamp) => {
  const sql = `UPDATE ChatParticipants SET LastReadTimestamp = ? WHERE ChatId = ? AND UserId = ? AND IsDeleted = ?`;
  await rds.getRecordFromRDS(conDB, sql, [timestamp, chatId, userId, IS_DELETED_FALSE]);
};

const getUserName = async (conDB, userId) => {
  const sql = `SELECT FirstName, LastName FROM Users WHERE UserId = ?`;
  const result = await rds.getRecordFromRDS(conDB, sql, [userId]);
  if (result?.length > 0) {
    return `${result[0].FirstName} ${result[0].LastName}`;
  }
  return 'Unknown';
};

const insertEventMessage = async (conDB, { chatId, agentId, action, affectedParticipants, timestamp }) => {
  console.log('[manageParticipants] Inserting event message for action:', action);
  const messageId = Date.now().toString();
  const messageText = buildEventMessageText(action, agentId, affectedParticipants);

  const sql = `INSERT INTO Messages (MessageId, ChatId, SenderId, RecieverId, MessageText, MessageType, MessageStatus, CreatedAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
  const params = [messageId, chatId, agentId, null, messageText, SYSTEM_MESSAGE_TYPE, MESSAGE_STATUS_DELIVERED, timestamp];
  await rds.getRecordFromRDS(conDB, sql, params);
  console.log('[manageParticipants] Event message inserted successfully');
};

const buildEventMessageText = (action, agentId, affectedParticipants) => {
  if (action === ACTION_ADD) {
    return JSON.stringify({ eventType: 'PARTICIPANTS_ADDED', actorId: agentId, participants: affectedParticipants });
  }
  if (action === ACTION_REMOVE) {
    return JSON.stringify({ eventType: 'PARTICIPANTS_REMOVED', actorId: agentId, participants: affectedParticipants });
  }
  return JSON.stringify({ eventType: 'PARTICIPANT_LEFT', actorId: agentId });
};

// ---------------------------------------------------------------------------
// AppSync helpers
// ---------------------------------------------------------------------------

const publishAppSyncEvents = async ({ action, chatId, agentId, participants, timestamp, groupMeta }) => {
  const appSyncUrl = process.env.appSyncUrl;
  const region = process.env.region;

  if (!appSyncUrl || !region) {
    throw new Error('AppSync URL or region is not configured.');
  }

  if (action === ACTION_ADD) {
    await publishAddEvents({ chatId, agentId, participants, timestamp, appSyncUrl, region, groupMeta });
  } else if (action === ACTION_REMOVE) {
    await publishToChannel({ channel: chatId, type: APPSYNC_TYPE_REMOVE, chatId, actorId: agentId, participants, timestamp, appSyncUrl, region });
  } else {
    await publishToChannel({ channel: chatId, type: APPSYNC_TYPE_LEAVE, chatId, actorId: agentId, participants, timestamp, appSyncUrl, region });
  }
};

const publishAddEvents = async ({ chatId, agentId, participants, timestamp, appSyncUrl, region, groupMeta }) => {
  // Publish to chatId channel for existing participants (unchanged payload)
  console.log('[manageParticipants] Publishing ADD event to chatId channel:', chatId);
  await publishToChannel({ channel: chatId, type: APPSYNC_TYPE_ADD, chatId, actorId: agentId, participants, timestamp, appSyncUrl, region });

  // Publish individually to each newly added participant (they aren't subscribed to chatId yet)
  // These events include groupName and all active participants for the new member to bootstrap
  const newParticipantIds = participants.map(p => p.agentId);
  console.log('[manageParticipants] Publishing ADD event individually to new participants:', newParticipantIds);

  const publishPromises = newParticipantIds.map(receiverId => {
    console.log('[manageParticipants] Publishing AppSync event to new participant:', receiverId);
    const enrichedPayload = {
      type: APPSYNC_TYPE_ADD,
      chatId,
      groupName: groupMeta?.groupName || null,
      actorId: agentId,
      timestamp,
      participants: groupMeta?.allParticipants || participants
    };
    const mutationData = {
      mutation: 'Publish',
      variables: {
        name: receiverId,
        data: JSON.stringify(enrichedPayload)
      }
    };
    return rds.publishToAppSync(mutationData, appSyncUrl, region);
  });

  await Promise.all(publishPromises);
  console.log('[manageParticipants] Individual participant events published');
};

const publishToChannel = async ({ channel, type, chatId, actorId, participants, timestamp, appSyncUrl, region }) => {
  const payload = { type, chatId, actorId, timestamp };
  if (participants) {
    payload.participants = participants;
  }

  const mutationData = {
    mutation: 'Publish',
    variables: {
      name: channel,
      data: JSON.stringify(payload)
    }
  };

  try {
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('[manageParticipants] AppSync event published to channel:', channel);
  } catch (publishError) {
    console.error('[manageParticipants] Error publishing AppSync event:', { error: publishError.message, channel, chatId });
    throw publishError;
  }
};

// ---------------------------------------------------------------------------
// Request parsing helpers
// ---------------------------------------------------------------------------

const getAuthenticatedAgentId = (event) => {
  const token = event?.headers?.bearer;
  const decoded = jwt.decode(token);
  return event?.requestContext?.authorizer?.agentId || decoded?.agentId || null;
};

const parseRequestBody = (rawBody) => {
  if (!rawBody) return null;
  if (typeof rawBody === 'object') return rawBody;
  try {
    return JSON.parse(rawBody);
  } catch (parseError) {
    console.error('[manageParticipants] Failed to parse request body:', { error: parseError.message });
    return null;
  }
};

const getSchemaForAction = (action) => {
  if (action === ACTION_ADD) return schemaAdd;
  if (action === ACTION_REMOVE) return schemaRemove;
  return schemaLeave;
};

const checkDuplicateParticipants = (participants) => {
  const unique = new Set(participants);
  if (unique.size !== participants.length) {
    return { valid: false, message: 'Duplicate participants are not allowed.' };
  }
  return { valid: true };
};

// ---------------------------------------------------------------------------
// Connection helper
// ---------------------------------------------------------------------------

const safeCloseConnection = async (conDB) => {
  if (!conDB) return;
  console.log('[manageParticipants] Closing DB connection');
  try {
    await rds.endConnection(conDB);
    console.log('[manageParticipants] DB connection closed successfully');
  } catch (closeError) {
    console.error('[manageParticipants] Error closing DB connection:', { error: closeError.message });
  }
};

// ---------------------------------------------------------------------------
// Response builders
// ---------------------------------------------------------------------------

const buildSuccessResponse = (callback, data) => {
  rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, 'Operation completed successfully.', data);
};

const buildErrorResponse = (callback, statusCode, message, details) => {
  rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, statusCode, message, details);
};

const buildValidationErrorResponse = (callback, details) => {
  rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, 'Invalid payload or headers provided.', details);
};