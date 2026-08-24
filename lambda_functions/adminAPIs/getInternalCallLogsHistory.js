const rds = require('rds');
const moment = require('rds/node_modules/moment-timezone');

exports.handler = async (event, _context, callback) => {
  try {
    const userId = event.headers.userid;

    if (!userId) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, "userid header is required.");
    }

    const body = parseRequestBody(event.body);
    const params = extractAndValidateParams(body);

    if (params.error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, params.error);
    }

    const result = await getInternalCallLogsHistory(userId, params);

    const response = rds.response;
    response.statusCode = 200;
    response.body = JSON.stringify({ status: 200, data: result });
    return callback(null, response);
  } catch (err) {
    console.error("Error retrieving internal call logs history:", { error: err.message, stack: err.stack });
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.EXCEPTION, rds.apiResponseCodes.SERVER_ERROR_500, "Failed to retrieve internal call logs history.");
  }
};

const parseRequestBody = (body) => {
  if (!body) return {};
  return typeof body === 'string' ? JSON.parse(body) : body;
};

const extractAndValidateParams = (body) => {
  const timeInterval = body.timeInterval || 'today';
  const timezone = body.timezone || 'UTC';
  const sortField = body.sortField || 'createdAt';
  const sortOrder = parseInt(body.sortOrder) === 1 ? 'ASC' : 'DESC';
  const globalSearch = body.globalSearch || '';

  const customStartDate = body.startDate || null;
  const customEndDate = body.endDate || null;

  let agents = body.agents || [];
  if (typeof agents === 'string') {
    agents = [agents];
  }

  if (!customStartDate || !customEndDate) {
    const allowedTimeIntervals = ['today', 'yesterday', '3days', 'week'];
    if (!allowedTimeIntervals.includes(timeInterval)) {
      return { error: "Invalid timeInterval. Allowed values: today, yesterday, 3days, week." };
    }
  }

  const allowedSortFields = ['createdAt', 'CallDuration', 'ReceiverName', 'SenderName'];
  const validSortField = allowedSortFields.includes(sortField) ? sortField : 'createdAt';

  const durationFilter = body.durationFilter || null;

  return { timeInterval, timezone, validSortField, sortOrder, globalSearch, customStartDate, customEndDate, agents, durationFilter };
};

const getInternalCallLogsHistory = async (userId, params) => {
  let conDB = null;

  try {
    conDB = await rds.createConnectionwithDB(userId, true);

    const { timeInterval, timezone, validSortField, sortOrder, globalSearch, customStartDate, customEndDate, agents, durationFilter } = params;
    const { startDate, endDate } = (customStartDate && customEndDate)
      ? { startDate: customStartDate, endDate: customEndDate }
      : getDateRange(timeInterval, timezone);

    const { whereClause, queryParams } = buildWhereClause(startDate, endDate, globalSearch, agents, durationFilter);

    const dataSql = `
      SELECT PeerId as ContactId, SenderId, SenderName, ReceiverId, ReceiverName, Action, CallDuration, createdAt
      FROM InternalCallLogs
      ${whereClause}
      ORDER BY ${validSortField} ${sortOrder}
    `;
    const records = await rds.getRecordFromRDS(conDB, dataSql, queryParams);
    await rds.endConnection(conDB);

    return { total: records.length, records };
  } catch (error) {
    console.error('Error fetching internal call logs history:', { error: error.message, userId });
    if (conDB) await rds.endConnection(conDB);
    return { total: 0, records: [] };
  }
};

const buildWhereClause = (startDate, endDate, globalSearch, agents = [], durationFilter = null) => {
  const conditions = [];
  const queryParams = [];

  // Date range filter
  conditions.push('createdAt BETWEEN ? AND ?');
  queryParams.push(startDate, endDate);

  // Exclude missed and declined records
  conditions.push("Action NOT IN ('callMissed', 'callRejected')");

  // Agent filter - applies to both Caller (SenderName) and Recipient (ReceiverName)
  if (agents.length > 0) {
    const placeholders = agents.map(() => '?').join(',');
    conditions.push(`(SenderName IN (${placeholders}) OR ReceiverName IN (${placeholders}))`);
    queryParams.push(...agents, ...agents);
  }

  // Duration filter (CallDuration is in seconds)
  if (durationFilter?.selectionType) {
    if (durationFilter.selectionType === 'Greater Than' && durationFilter.from !== null) {
      conditions.push('CallDuration > ?');
      queryParams.push(durationFilter.from);
    } else if (durationFilter.selectionType === 'Less Than' && durationFilter.to !== null) {
      conditions.push('CallDuration < ?');
      queryParams.push(durationFilter.to);
    } else if (durationFilter.selectionType === 'Between' && durationFilter.from !== null && durationFilter.to !== null) {
      conditions.push('CallDuration BETWEEN ? AND ?');
      queryParams.push(durationFilter.from, durationFilter.to);
    }
  }

  // Global search
  if (globalSearch && globalSearch.trim() !== '') {
    const searchTerm = `%${globalSearch.trim().toLowerCase()}%`;
    conditions.push('(LOWER(PeerId) LIKE ? OR LOWER(SenderName) LIKE ? OR LOWER(ReceiverName) LIKE ?)');
    queryParams.push(searchTerm, searchTerm, searchTerm);
  }

  return { whereClause: `WHERE ${conditions.join(' AND ')}`, queryParams };
};

const buildSupervisorFilter = (conditions, queryParams, agents, initiationMethods) => {
  const placeholders = agents.map(() => '?').join(',');
  const direction = getSingleDirection(initiationMethods);

  if (direction === 'INBOUND') {
    conditions.push(`ReceiverName IN (${placeholders})`);
    queryParams.push(...agents);
  } else if (direction === 'OUTBOUND') {
    conditions.push(`SenderName IN (${placeholders})`);
    queryParams.push(...agents);
  } else {
    conditions.push(`(SenderName IN (${placeholders}) OR ReceiverName IN (${placeholders}))`);
    queryParams.push(...agents, ...agents);
  }
};

const buildAgentFilter = (conditions, queryParams, agentId, initiationMethods) => {
  const direction = getSingleDirection(initiationMethods);

  if (direction === 'INBOUND') {
    conditions.push('(ReceiverId = ? AND SenderId != ?)');
    queryParams.push(agentId, agentId);
  } else if (direction === 'OUTBOUND') {
    conditions.push('SenderId = ?');
    queryParams.push(agentId);
  } else {
    conditions.push('(SenderId = ? OR ReceiverId = ?)');
    queryParams.push(agentId, agentId);
  }
};

const getSingleDirection = (initiationMethods) => {
  return initiationMethods.length === 1 ? initiationMethods[0] : null;
};

const getDateRange = (timeInterval, timezone) => {
  const now = moment().tz(timezone);
  const daysBack = { '3days': 3, 'week': 7 };

  if (timeInterval === 'yesterday') {
    return {
      startDate: now.clone().subtract(1, 'day').startOf('day').utc().format('YYYY-MM-DD HH:mm:ss'),
      endDate: now.clone().subtract(1, 'day').endOf('day').utc().format('YYYY-MM-DD HH:mm:ss')
    };
  }

  const subtractDays = daysBack[timeInterval] || 0;
  return {
    startDate: now.clone().subtract(subtractDays, 'days').startOf('day').utc().format('YYYY-MM-DD HH:mm:ss'),
    endDate: now.clone().utc().format('YYYY-MM-DD HH:mm:ss')
  };
};
