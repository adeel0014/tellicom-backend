const rds = require('rds');
const moment = require('rds/node_modules/moment-timezone');

exports.handler = async (event, _context, callback) => {
  try {
    console.log("Event received:", JSON.stringify(event));
    const userId = event.headers.userid;
    const agentId = event["requestContext"]["authorizer"]["agentId"];

    if (!userId) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, "userid header is required.");
    }

    if (!agentId) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, "agentId not found in JWT token.");
    }

    const body = parseRequestBody(event.body);
    const params = extractAndValidateParams(body);

    if (params.error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, params.error);
    }

    const result = await getInternalCallLogsHistory(userId, agentId, params);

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
  const excludeMissedDeclined = body.excludeMissedDeclined || false;
  const durationFrom = body.durationFrom || null;
  const durationTo = body.durationTo || null;

  // Custom date range (takes precedence over timeInterval when provided)
  const customStartDate = body.startDate || null;
  const customEndDate = body.endDate || null;

  // Parse agents (for supervisor mode - filter by agent names)
  let agents = body.agents || [];
  if (typeof agents === 'string') {
    agents = [agents];
  }

  // Parse initiationMethods
  let initiationMethods = body.initiationMethods || [];
  if (typeof initiationMethods === 'string') {
    initiationMethods = [initiationMethods];
  }

  // Only validate timeInterval if custom dates are NOT provided
  if (!customStartDate || !customEndDate) {
    const allowedTimeIntervals = ['today', 'yesterday', '3days', 'week'];
    if (!allowedTimeIntervals.includes(timeInterval)) {
      return { error: "Invalid timeInterval. Allowed values: today, yesterday, 3days, week." };
    }
  }

  // Validate sortField
  const allowedSortFields = ['createdAt', 'CallDuration', 'ReceiverName', 'SenderName'];
  const validSortField = allowedSortFields.includes(sortField) ? sortField : 'createdAt';

  // Validate initiationMethods
  const allowedMethods = ['INBOUND', 'OUTBOUND'];
  for (const method of initiationMethods) {
    if (!allowedMethods.includes(method)) {
      return { error: "Invalid initiationMethods. Allowed values: INBOUND, OUTBOUND." };
    }
  }

  return { timeInterval, timezone, validSortField, sortOrder, globalSearch, initiationMethods, customStartDate, customEndDate, agents, excludeMissedDeclined, durationFrom, durationTo };
};

const getInternalCallLogsHistory = async (userId, agentId, params) => {
  let conDB = null;

  try {
    conDB = await rds.createConnectionwithDB(userId, true);

    const { timeInterval, timezone, validSortField, sortOrder, globalSearch, initiationMethods, customStartDate, customEndDate, agents, excludeMissedDeclined, durationFrom, durationTo } = params;
    // Use custom date range if provided, otherwise fall back to timeInterval
    const { startDate, endDate } = (customStartDate && customEndDate)
      ? { startDate: customStartDate, endDate: customEndDate }
      : getDateRange(timeInterval, timezone);

    const { whereClause, queryParams } = buildWhereClause({
      agentId, startDate, endDate, initiationMethods, globalSearch, agents, excludeMissedDeclined, durationFrom, durationTo
    });

    // Fetch all filtered records (pagination handled client-side)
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
    console.error('Error fetching internal call logs history:', { error: error.message, userId, agentId });
    if (conDB) await rds.endConnection(conDB);
    return { total: 0, records: [] };
  }
};

const buildWhereClause = ({ agentId, startDate, endDate, initiationMethods, globalSearch, agents = [], excludeMissedDeclined = false, durationFrom = null, durationTo = null }) => {
  const conditions = [];
  const queryParams = [];

  // Date range
  conditions.push('createdAt BETWEEN ? AND ?');
  queryParams.push(startDate, endDate);

  // Exclude missed and declined calls (for Interaction Explorer / supervisor mode)
  if (excludeMissedDeclined) {
    conditions.push("LOWER(Action) NOT IN ('callmissed', 'declined', 'callrejected')");
  }

  // Duration filter
  if (durationFrom) {
    conditions.push('CallDuration >= ?');
    queryParams.push(parseInt(durationFrom));
  }
  if (durationTo) {
    conditions.push('CallDuration <= ?');
    queryParams.push(parseInt(durationTo));
  }

  // Agent/direction filter
  if (agents.length > 0) {
    buildSupervisorFilter(conditions, queryParams, agents, initiationMethods);
  } else if (!excludeMissedDeclined) {
    // Only restrict to current agent's calls in agent mode (Recent Activities)
    // In supervisor mode (Interaction Explorer), show all records when no agent filter is selected
    buildAgentFilter(conditions, queryParams, agentId, initiationMethods);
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
    // Exclude only declined when inbound filter is applied (missed calls are valid inbound)
    conditions.push("LOWER(Action) NOT IN ('declined', 'callrejected')");
  } else if (direction === 'OUTBOUND') {
    conditions.push('SenderId = ?');
    queryParams.push(agentId);
    // Exclude missed/declined when outbound filter is applied
    conditions.push("LOWER(Action) NOT IN ('callmissed', 'declined', 'callrejected')");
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
