import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require('rds');
const Joi = require('rds/node_modules/joi');
const jwt = require("rds/node_modules/jsonwebtoken");

// Constants
const GROUP_NAME_MAX_LENGTH = 50;
const SYSTEM_MESSAGE_TEXT = 'GROUP_NAME_UPDATED';
const SYSTEM_MESSAGE_TYPE = 'event';
const MESSAGE_STATUS_DELIVERED = 'Delivered';
const APPSYNC_EVENT_TYPE = 'OMNI_CHAT_GROUP_UPDATED';
const IS_GROUP_TRUE = 1;

const schema = Joi.object({
  userid: Joi.string().required(),
  groupName: Joi.string().required()
}).unknown(true);

export const handler = async (event, context, callback) => {
  console.log('[updateGroup] Lambda invoked');
  console.log('[updateGroup] Raw event body:', event?.body);
  console.log('[updateGroup] Path parameters:', event?.pathParameters);
  console.log('[updateGroup] Auth context:', event?.requestContext?.authorizer);

  let conDB;

  try {
    console.log('[updateGroup] Running pre-validations');
    const preValidation = runPreValidations(event, callback);
    if (preValidation.failed) {
      console.log('[updateGroup] Pre-validation failed, returning error response');
      return;
    }
    console.log('[updateGroup] Pre-validations passed');

    const { agentId, userid, chatId, groupName } = preValidation.data;
    console.log('[updateGroup] Extracted data:', { agentId, userid, chatId, groupName });

    conDB = await rds.createConnectionwithDB(userid, true);
    const timezone = await rds.getTimezone(conDB);
    const updateTimestamp = await rds.formatTimezone(timezone, Date.now());
    console.log('[updateGroup] DB connected, timezone resolved:', { timezone, updateTimestamp });

    console.log('[updateGroup] Running DB validations');
    const dbValidationResult = await runDbValidations(conDB, callback, { chatId, groupName });
    if (dbValidationResult?.failed) {
      console.log('[updateGroup] DB validation failed, returning error response');
      return;
    }
    const { oldGroupName } = dbValidationResult;
    console.log('[updateGroup] DB validations passed, oldGroupName:', oldGroupName);

    await persistGroupUpdate(conDB, { chatId, groupName, agentId, oldGroupName, updateTimestamp });

    console.log('[updateGroup] Publishing AppSync event');
    await publishGroupUpdateEvent({
      chatId,
      agentId,
      oldGroupName,
      newGroupName: groupName,
      timestamp: updateTimestamp
    });
    console.log('[updateGroup] AppSync event published successfully');

    console.log('[updateGroup] Returning success response');
    buildSuccessResponse(callback, {
      chatId,
      groupName,
      updatedBy: agentId,
      updatedAt: updateTimestamp
    });
    return;
  } catch (error) {
    console.error('[updateGroup] Handler failed:', { error: error.message, stack: error.stack });
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      'Internal server error.'
    );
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
    console.log('[updateGroup] Auth failed: agentId missing');
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.UNAUTHORIZED_401,
      'Unauthorized: agent identity is missing.'
    );
    return { failed: true };
  }

  const chatId = event?.pathParameters?.chatId;
  if (!chatId || chatId.trim().length === 0) {
    console.log('[updateGroup] chatId path parameter missing');
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.BAD_REQUEST_400,
      'chatId path parameter is required.'
    );
    return { failed: true };
  }

  const requestBody = parseRequestBody(event.body);
  if (!requestBody) {
    console.log('[updateGroup] Request body missing or invalid JSON');
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.BAD_REQUEST_400,
      'Request body is missing or invalid JSON.'
    );
    return { failed: true };
  }
  console.log('[updateGroup] Parsed request body:', requestBody);

  const { error, value } = schema.validate({ ...requestBody, ...event.headers });
  if (error) {
    console.log('[updateGroup] Joi validation failed:', error.details);
    buildValidationErrorResponse(callback, error.details);
    return { failed: true };
  }
  console.log('[updateGroup] Joi validation successful');

  const groupNameValidation = validateGroupName(value.groupName);
  if (!groupNameValidation.valid) {
    console.log('[updateGroup] Group name validation failed:', groupNameValidation.message);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.BAD_REQUEST_400,
      groupNameValidation.message
    );
    return { failed: true };
  }
  console.log('[updateGroup] Group name validation successful');

  return {
    data: {
      agentId,
      userid: value.userid,
      chatId,
      groupName: value.groupName
    }
  };
};

const runDbValidations = async (conDB, callback, { chatId, groupName }) => {
  console.log('[updateGroup] Checking group existence for chatId:', chatId);
  const existingGroup = await findGroupByChatId(conDB, chatId);
  if (!existingGroup) {
    console.log('[updateGroup] Group not found for chatId:', chatId);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.NOT_FOUND_404,
      'Group chat not found.'
    );
    return { failed: true };
  }
  console.log('[updateGroup] Group found:', existingGroup);

  console.log('[updateGroup] Checking duplicate group name (excluding current)');
  const duplicateExists = await checkDuplicateGroupName(conDB, groupName, chatId);
  if (duplicateExists) {
    console.log('[updateGroup] Duplicate group name detected:', groupName);
    buildErrorResponse(
      callback,
      rds.apiResponseCodes.CONFLICT_409,
      'A group with the provided name already exists.'
    );
    return { failed: true };
  }
  console.log('[updateGroup] Duplicate group name check passed');

  return { oldGroupName: existingGroup.GroupName };
};

const persistGroupUpdate = async (conDB, { chatId, groupName, agentId, oldGroupName, updateTimestamp }) => {
  console.log('[updateGroup] Starting DB transaction');
  await conDB.promise().beginTransaction();
  console.log('[updateGroup] DB transaction started successfully');

  try {
    await updateGroupName(conDB, { chatId, groupName, updateTimestamp });
    await insertSystemEventMessage(conDB, { chatId, agentId, oldGroupName, newGroupName: groupName, updateTimestamp });

    console.log('[updateGroup] Committing DB transaction');
    await conDB.promise().commit();
    console.log('[updateGroup] DB transaction committed successfully');
  } catch (dbError) {
    console.error('[updateGroup] Transaction failed. Rolling back.', {
      error: dbError.message,
      stack: dbError.stack
    });
    await conDB.promise().rollback();
    console.log('[updateGroup] DB transaction rolled back successfully');
    throw dbError;
  }
};

const safeCloseConnection = async (conDB) => {
  if (!conDB) return;
  console.log('[updateGroup] Closing DB connection');
  try {
    await rds.endConnection(conDB);
    console.log('[updateGroup] DB connection closed successfully');
  } catch (closeError) {
    console.error('[updateGroup] Error closing DB connection:', { error: closeError.message });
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
    console.error('[updateGroup] Failed to parse request body:', { error: parseError.message });
    return null;
  }
};

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// DB query helpers
// ---------------------------------------------------------------------------

const findGroupByChatId = async (conDB, chatId) => {
  const sql = `SELECT ChatId, GroupName, CreatedBy FROM Chats
               WHERE ChatId = ? AND IsGroup = ?
               LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [chatId, IS_GROUP_TRUE]);
  console.log('[updateGroup] findGroupByChatId result:', result);
  return result?.length > 0 ? result[0] : null;
};

const checkDuplicateGroupName = async (conDB, groupName, currentChatId) => {
  const normalizedGroupName = groupName.trim().toLowerCase();
  console.log('[updateGroup] Checking group name uniqueness (excluding self):', {
    normalizedGroupName,
    currentChatId
  });
  const sql = `SELECT ChatId, GroupName FROM Chats
               WHERE IsGroup = ?
                 AND LOWER(TRIM(GroupName)) = LOWER(TRIM(?))
                 AND ChatId != ?
               LIMIT 1`;
  const result = await rds.getRecordFromRDS(conDB, sql, [IS_GROUP_TRUE, normalizedGroupName, currentChatId]);
  console.log('[updateGroup] checkDuplicateGroupName DB result:', result);
  const exists = result?.length > 0;
  console.log('[updateGroup] checkDuplicateGroupName final match:', exists);
  return exists;
};

const updateGroupName = async (conDB, { chatId, groupName, updateTimestamp }) => {
  console.log('[updateGroup] Updating group name:', { chatId, groupName, updateTimestamp });
  const sql = `UPDATE Chats
               SET GroupName = ?, LastMessageTimestamp = ?
               WHERE ChatId = ? AND IsGroup = ?`;
  const params = [groupName, updateTimestamp, chatId, IS_GROUP_TRUE];
  await rds.getRecordFromRDS(conDB, sql, params);
  console.log('[updateGroup] Group name updated successfully');
};

const insertSystemEventMessage = async (conDB, { chatId, agentId, oldGroupName, newGroupName, updateTimestamp }) => {
  console.log('[updateGroup] Inserting system event message');
  const messageId = Date.now().toString();
  const messageText = JSON.stringify({
    eventType: SYSTEM_MESSAGE_TEXT,
    actorId: agentId,
    oldGroupName,
    newGroupName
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
    updateTimestamp
  ];
  await rds.getRecordFromRDS(conDB, sql, params);
  console.log('[updateGroup] System event message inserted successfully');
};

// ---------------------------------------------------------------------------
// AppSync helpers
// ---------------------------------------------------------------------------

const publishGroupUpdateEvent = async ({ chatId, agentId, oldGroupName, newGroupName, timestamp }) => {
  const appSyncUrl = process.env.appSyncUrl;
  const region = process.env.region;

  if (!appSyncUrl || !region) {
    throw new Error('AppSync URL or region is not configured.');
  }

  console.log('[updateGroup] Publishing AppSync event to chatId:', chatId);
  const mutationData = {
    mutation: 'Publish',
    variables: {
      name: chatId,
      data: JSON.stringify({
        type: APPSYNC_EVENT_TYPE,
        chatId,
        updatedBy: agentId,
        oldGroupName,
        newGroupName,
        timestamp
      })
    }
  };

  try {
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('[updateGroup] AppSync event published successfully for chatId:', chatId);
  } catch (publishError) {
    console.error('[updateGroup] Error publishing AppSync event:', {
      error: publishError.message,
      chatId
    });
    throw publishError;
  }
};

// ---------------------------------------------------------------------------
// Response builders
// ---------------------------------------------------------------------------

const buildSuccessResponse = (callback, data) => {
  rds.apiSuccessResponse(
    callback,
    rds.apiResponseTypes.INFORMATION,
    rds.apiResponseCodes.OK_200,
    'Group name updated successfully.',
    data
  );
};

const buildErrorResponse = (callback, statusCode, message, details) => {
  rds.apiErrorResponse(
    callback,
    rds.apiResponseTypes.ERRORS,
    statusCode,
    message,
    details
  );
};

const buildValidationErrorResponse = (callback, details) => {
  rds.apiErrorResponse(
    callback,
    rds.apiResponseTypes.ERRORS,
    rds.apiResponseCodes.UNPROCESSABLE_422,
    'Invalid payload or headers provided.',
    details
  );
};