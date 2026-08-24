import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');
const Joi = require('rds/node_modules/joi');
const jwt = require("rds/node_modules/jsonwebtoken");

// Constants
const GROUP_NAME_MAX_LENGTH = 50;
const MIN_TOTAL_PARTICIPANTS = 2;
const MAX_TOTAL_PARTICIPANTS = 20;
const MAX_GROUPS_PER_USER = 20;
const SYSTEM_MESSAGE_TEXT = 'GROUP_CREATED';
const SYSTEM_MESSAGE_TYPE = 'event';
const MESSAGE_STATUS_DELIVERED = 'Delivered';
const APPSYNC_EVENT_TYPE = 'OMNI_CHAT_CREATED';
const IS_GROUP_TRUE = 1;
const DEFAULT_UNREAD_COUNT = 0;

const schema = Joi.object({
  userid: Joi.string().required(),
  chatId: Joi.string().trim().required(),
  groupName: Joi.string().required(),
  participants: Joi.array().items(Joi.string().trim().min(1)).required()
}).unknown(true);

export const handler = async (event, context, callback) => {
  console.log('[createGroup] Lambda invoked');
  console.log('[createGroup] Raw event body:', event?.body);
  console.log('[createGroup] Auth context:', event?.requestContext?.authorizer);

  let conDB;

  try {
    console.log('[createGroup] Running pre-validations');
    const preValidation = runPreValidations(event, callback);
    if (preValidation.failed) {
      console.log('[createGroup] Pre-validation failed, returning error response');
      return;
    }
    console.log('[createGroup] Pre-validations passed');

    const { agentId, userid, chatId, groupName, participants } = preValidation.data;
    const allParticipants = [agentId, ...participants];
    console.log('[createGroup] Extracted data:', { agentId, userid, chatId, groupName, participants, allParticipants });

    conDB = await rds.createConnectionwithDB(userid, true);
    const timezone = await rds.getTimezone(conDB);
    const creationTimestamp = await rds.formatTimezone(timezone, Date.now());
    console.log('[createGroup] DB connected, timezone resolved:', { timezone, creationTimestamp });

    console.log('[createGroup] Running DB validations');
    const dbValidationResult = await runDbValidations(conDB, callback, {
      chatId,
      groupName,
      allParticipants
    });
    if (dbValidationResult?.failed) {
      console.log('[createGroup] DB validation failed, returning error response');
      return;
    }
    console.log('[createGroup] DB validations passed');

    await persistGroupChat(conDB, {
      chatId,
      groupName,
      agentId,
      allParticipants,
      creationTimestamp
    });

    console.log('[createGroup] Publishing AppSync events');
    await publishGroupCreationEvents({
      chatId,
      groupName,
      participants,
      creatorId: agentId,
      timestamp: creationTimestamp
    });
    console.log('[createGroup] All AppSync events published successfully');

    console.log('[createGroup] Returning success response');
    return buildSuccessResponse(callback, {
      chatId,
      groupName,
      createdBy: agentId,
      participants: allParticipants,
      createdAt: creationTimestamp
    });
  } catch (error) {
    console.error('[createGroup] Handler failed:', { error: error.message, stack: error.stack });
    return buildErrorResponse(
      callback,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      'Internal server error.'
    );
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
    console.log('[createGroup] Auth failed: agentId missing');
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.UNAUTHORIZED_401,
      'Unauthorized: agent identity is missing.'
    );
    return { failed: true };
  }

  const requestBody = parseRequestBody(event.body);
  if (!requestBody) {
    console.log('[createGroup] Request body missing or invalid JSON');
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.BAD_REQUEST_400,
      'Request body is missing or invalid JSON.'
    );
    return { failed: true };
  }
  console.log('[createGroup] Parsed request body:', requestBody);

  const { error, value } = schema.validate({ ...requestBody, ...event.headers });
  if (error) {
    console.log('[createGroup] Joi validation failed:', error.details);
    buildValidationErrorResponse(callback, error.details);
    return { failed: true };
  }
  console.log('[createGroup] Joi validation successful');

  const payloadValidation = validatePayload({
    chatId: value.chatId,
    groupName: value.groupName,
    participants: value.participants,
    agentId
  });
  if (!payloadValidation.valid) {
    console.log('[createGroup] Payload validation failed:', payloadValidation.message);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.BAD_REQUEST_400,
      payloadValidation.message
    );
    return { failed: true };
  }
  console.log('[createGroup] Payload validation successful');

  return {
    data: {
      agentId,
      userid: value.userid,
      chatId: value.chatId,
      groupName: value.groupName,
      participants: value.participants
    }
  };
};

const runDbValidations = async (conDB, callback, { chatId, groupName, allParticipants }) => {
  if (await checkChatIdExists(conDB, chatId)) {
    console.log('[createGroup] Duplicate chatId detected:', chatId);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.CONFLICT_409,
      'A chat with the provided chatId already exists.'
    );
    return { failed: true };
  }
  console.log('[createGroup] Duplicate chatId validation passed');

  if (await checkGroupNameExists(conDB, groupName)) {
    console.log('[createGroup] Duplicate group name detected:', groupName);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.CONFLICT_409,
      'A group with the provided name already exists.'
    );
    return { failed: true };
  }
  console.log('[createGroup] Duplicate group name validation passed');

  console.log('[createGroup] Checking group membership limits for users:', allParticipants);
  const limitCheck = await validateGroupMembershipLimits(conDB, allParticipants);
  if (!limitCheck.valid) {
    console.log('[createGroup] Group membership limit exceeded:', limitCheck);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.FORBIDDEN_403,
      limitCheck.message,
      { usersAtLimit: limitCheck.users }
    );
    return { failed: true };
  }
  console.log('[createGroup] Group membership limit validation passed');

  return null;
};

const persistGroupChat = async (conDB, { chatId, groupName, agentId, allParticipants, creationTimestamp }) => {
  console.log('[createGroup] Starting DB transaction');
  await conDB.promise().beginTransaction();
  console.log('[createGroup] DB transaction started successfully');

  try {
    await createGroupChat(conDB, { chatId, groupName, agentId, creationTimestamp });
    await insertInitialEventMessage(conDB, { chatId, agentId, groupName, creationTimestamp });
    await saveParticipants(conDB, { chatId, allParticipants, creationTimestamp, agentId });

    console.log('[createGroup] Committing DB transaction');
    await conDB.promise().commit();
    console.log('[createGroup] DB transaction committed successfully');
  } catch (dbError) {
    console.error('[createGroup] Transaction failed. Rolling back.', {
      error: dbError.message,
      stack: dbError.stack
    });
    await conDB.promise().rollback();
    console.log('[createGroup] DB transaction rolled back successfully');
    throw dbError;
  }
};

const safeCloseConnection = async (conDB) => {
  if (!conDB) return;
  console.log('[createGroup] Closing DB connection');
  try {
    await rds.endConnection(conDB);
    console.log('[createGroup] DB connection closed successfully');
  } catch (closeError) {
    console.error('[createGroup] Error closing DB connection:', { error: closeError.message });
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
  if (!rawBody) {
    return null;
  }
  if (typeof rawBody === 'object') {
    return rawBody;
  }
  try {
    return JSON.parse(rawBody);
  } catch (parseError) {
    console.error('[createGroup] Failed to parse request body:', { error: parseError.message });
    return null;
  }
};

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const validatePayload = ({ chatId, groupName, participants, agentId }) => {
  const chatIdResult = validateChatId(chatId);
  if (!chatIdResult.valid) return chatIdResult;

  const groupNameResult = validateGroupName(groupName);
  if (!groupNameResult.valid) return groupNameResult;

  return validateParticipants(participants, agentId);
};

const validateChatId = (chatId) => {
  if (typeof chatId !== 'string' || chatId.trim().length === 0) {
    return { valid: false, message: 'chatId is required and must be a non-empty string.' };
  }
  return { valid: true };
};

const validateGroupName = (groupName) => {
  if (typeof groupName !== 'string') {
    return { valid: false, message: 'groupName must be a string.' };
  }
  const trimmed = groupName.trim();
  if (trimmed.length === 0) {
    return { valid: false, message: 'groupName cannot be empty.' };
  }
  if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
    return { valid: false, message: `groupName cannot exceed ${GROUP_NAME_MAX_LENGTH} characters.` };
  }
  return { valid: true };
};

const validateParticipants = (participants, agentId) => {
  if (!Array.isArray(participants)) {
    return { valid: false, message: 'participants must be an array.' };
  }

  if (participants.includes(agentId)) {
    return { valid: false, message: 'Creator must not be included in participants array.' };
  }

  const uniqueParticipants = new Set(participants);
  if (uniqueParticipants.size !== participants.length) {
    return { valid: false, message: 'Duplicate participants are not allowed.' };
  }

  const totalParticipants = participants.length + 1;
  if (totalParticipants < MIN_TOTAL_PARTICIPANTS) {
    return {
      valid: false,
      message: `A group must have at least ${MIN_TOTAL_PARTICIPANTS} participants including creator.`
    };
  }
  if (totalParticipants > MAX_TOTAL_PARTICIPANTS) {
    return {
      valid: false,
      message: `A group cannot exceed ${MAX_TOTAL_PARTICIPANTS} participants including creator.`
    };
  }

  return { valid: true };
};

const validateGroupMembershipLimits = async (conDB, allParticipants) => {
  const overLimitUsers = await findUsersExceedingGroupLimit(conDB, allParticipants);
  console.log('[createGroup] Users exceeding group limit:', overLimitUsers);
  if (overLimitUsers.length > 0) {
    return {
      valid: false,
      message: `One or more participants have reached the maximum of ${MAX_GROUPS_PER_USER} group chats.`,
      users: overLimitUsers
    };
  }
  return { valid: true };
};

// ---------------------------------------------------------------------------
// DB query helpers
// ---------------------------------------------------------------------------

const checkChatIdExists = async (conDB, chatId) => {
  console.log('[createGroup] Checking existing chatId:', chatId);
  const sql = 'SELECT ChatId FROM Chats WHERE ChatId = ? LIMIT 1';
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId]);
  console.log('[createGroup] checkChatIdExists result:', result);
  return result?.length > 0;
};

const checkGroupNameExists = async (conDB, groupName) => {
  const normalizedGroupName = groupName.trim().toLowerCase();
  console.log('[createGroup] Checking group name uniqueness:', {
    originalGroupName: groupName,
    normalizedGroupName
  });
  const sql = `SELECT ChatId, GroupName FROM Chats
               WHERE IsGroup = ?
                 AND LOWER(TRIM(GroupName)) = LOWER(TRIM(?))
               LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [IS_GROUP_TRUE, normalizedGroupName]);
  console.log('[createGroup] checkGroupNameExists DB result:', result);
  const exists = result?.length > 0;
  console.log('[createGroup] checkGroupNameExists final match:', exists);
  return exists;
};

const findUsersExceedingGroupLimit = async (conDB, userIds) => {
  if (!userIds.length) return [];

  const placeholders = userIds.map(() => '?').join(',');
  const sql = `SELECT cp.UserId, COUNT(*) AS GroupCount
               FROM ChatParticipants cp
               INNER JOIN Chats c ON c.ChatId = cp.ChatId
               WHERE cp.UserId IN (${placeholders})
               AND c.IsGroup = ? AND cp.IsDeleted = ?
               GROUP BY cp.UserId
               HAVING GroupCount >= ?`;

  const params = [...userIds, IS_GROUP_TRUE, 0, MAX_GROUPS_PER_USER];
  const rows = await rds.getRecordFromRDS(conDB, sql, params);
  return rows?.length ? rows.map(row => row.UserId) : [];
};

const createGroupChat = async (conDB, { chatId, groupName, agentId, creationTimestamp }) => {
  console.log('[createGroup] Creating group chat row:', { chatId, groupName, agentId, creationTimestamp });
  const sql = `INSERT INTO Chats (ChatId, LastMessageTimestamp, IsGroup, GroupName, CreatedBy)
               VALUES (?, ?, ?, ?, ?)`;
  const params = [chatId, creationTimestamp, IS_GROUP_TRUE, groupName, agentId];
  await rds.getRecordFromRDS(conDB, sql, params);
  console.log('[createGroup] Group chat row created successfully');
};

const insertInitialEventMessage = async (conDB, { chatId, agentId, groupName, creationTimestamp }) => {
  console.log('[createGroup] Inserting initial system message');
  const messageId = Date.now().toString();
  const messageText = JSON.stringify({
    eventType: SYSTEM_MESSAGE_TEXT,
    actorId: agentId,
    groupName
  });
  const sql = `INSERT INTO Messages
               (MessageId, ChatId, SenderId, RecieverId, MessageText, MessageType, MessageStatus, CreatedAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
  const params = [
    messageId,
    chatId,
    agentId,
    null,
    messageText,
    SYSTEM_MESSAGE_TYPE,
    MESSAGE_STATUS_DELIVERED,
    creationTimestamp
  ];
  await rds.getRecordFromRDS(conDB, sql, params);
  console.log('[createGroup] Initial system message inserted successfully');
};

const saveParticipants = async (conDB, { chatId, allParticipants, creationTimestamp, agentId }) => {
  console.log('[createGroup] Saving participants:', allParticipants);
  const sql = `INSERT INTO ChatParticipants (ChatId, UserId, LastReadTimestamp, UnreadCount)
               VALUES (?, ?, ?, ?)`;

  const inserts = allParticipants.map(userId =>
    rds.getRecordFromRDS(conDB, sql, [chatId, userId, userId === agentId ? creationTimestamp : null, DEFAULT_UNREAD_COUNT])
  );

  await Promise.all(inserts);
  console.log('[createGroup] Participants saved successfully');
};

// ---------------------------------------------------------------------------
// AppSync helpers
// ---------------------------------------------------------------------------

const publishGroupCreationEvents = async ({ chatId, groupName, participants, creatorId, timestamp }) => {
  const appSyncUrl = process.env.appSyncUrl;
  const region = process.env.region;

  if (!appSyncUrl || !region) {
    throw new Error('AppSync URL or region is not configured.');
  }

  const messageId = Date.now().toString();
  const allParticipants = [creatorId, ...participants];

  const publishPromises = participants.map(receiverId =>
    publishSingleGroupEvent({
      receiverId,
      chatId,
      groupName,
      creatorId,
      participants: allParticipants,
      timestamp,
      messageId,
      appSyncUrl,
      region
    })
  );

  await Promise.all(publishPromises);
};

const publishSingleGroupEvent = async ({
  receiverId,
  chatId,
  groupName,
  creatorId,
  participants,
  timestamp,
  messageId,
  appSyncUrl,
  region
}) => {
  console.log('[createGroup] Publishing AppSync event to participant:', receiverId);
  const mutationData = {
    mutation: 'Publish',
    variables: {
      name: receiverId,
      data: JSON.stringify({
        type: APPSYNC_EVENT_TYPE,
        messageId,
        chatId,
        createdBy: creatorId,
        groupName,
        participants,
        agentId: receiverId,
        timestamp
      })
    }
  };

  try {
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('[createGroup] AppSync event published successfully for:', receiverId);
  } catch (publishError) {
    console.error('[createGroup] Error publishing AppSync event:', {
      error: publishError.message,
      receiverId,
      chatId
    });
    throw publishError;
  }
};

// ---------------------------------------------------------------------------
// Response builders
// ---------------------------------------------------------------------------

const buildSuccessResponse = (callback, data) => {
  return rds.apiSuccessResponse(
    callback,
    rds.apiResponseTypes.INFORMATION,
    rds.apiResponseCodes.OK_200,
    'Group chat created successfully.',
    data
  );
};

const buildErrorResponse = (callback, statusCode, message, details) => {
  return rds.apiErrorResponse(
    callback,
    rds.apiResponseTypes.ERRORS,
    statusCode,
    message,
    details
  );
};

const buildValidationErrorResponse = (callback, details) => {
  return rds.apiErrorResponse(
    callback,
    rds.apiResponseTypes.ERRORS,
    rds.apiResponseCodes.UNPROCESSABLE_422,
    'Invalid payload or headers provided.',
    details
  );
};