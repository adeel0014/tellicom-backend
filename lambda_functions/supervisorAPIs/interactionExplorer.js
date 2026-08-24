const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_CONTACTID_REGEX = /^\d{10,}$/;

const parseRequestBody = (body) => {
  if (body?.filter) {
    body.filters = JSON.parse(decodeURIComponent(body.filter));
    delete body.filter;
  }
  
  // Trim contactNumber if it exists
  if (body.filters?.contactNumber) {
    body.filters.contactNumber = body.filters.contactNumber.trim();
  }
  
  return body;
};

const getSupervisorId = (validatedData, event) => {
  return validatedData.userrole === "supervisor" ? event.requestContext.authorizer.agentId : null;
};

const getFieldMapping = (filters = {}) => ({
  startDate: "CD.InitiationTimestamp BETWEEN  ?",
  endDate: " ?",
  contactNumber: (UUID_REGEX.test(filters.contactNumber) || NUMERIC_CONTACTID_REGEX.test(filters.contactNumber)) ? "(CD.ContactId = ? OR CD.InitialContactId = ?)" : "CD.ContactAddress = ?",
  DurationTo: "(COALESCE(CD.AgentInteractionDuration, 0) + COALESCE(CD.ACW, 0) + COALESCE(CD.CustomerHoldDuration, 0)) < ?",
  DurationFrom: "(COALESCE(CD.AgentInteractionDuration, 0) + COALESCE(CD.ACW, 0) + COALESCE(CD.CustomerHoldDuration, 0)) > ?",
  recordings: "(CD.RecordingId is not null AND CD.Channel = 'VOICE')",
  queues: "CD.QueueId IN (?)",
  channels: "CD.Channel IN (?)",
  feedbackScoreMax: "CD.Feedback <= ?",
  feedbackScoreMin: "CD.Feedback >= ?",
  callDirection: "CD.InitiationMethod IN (?)",
  segments: "CD.CallType IN (?)",
});

const appendWhereClause = (query, tempquery, filters) => {
  if (filterCheck(filters)) {
    return tempquery === query ? query + " WHERE" : tempquery + " AND";
  }
  return tempquery;
};

const processFilterValue = (key, value, field) => {
  if (['queues', 'channels', 'callDirection', 'segments'].includes(key)) {
    field.push(Array.isArray(value) ? value : value.split(","));
  } else if (key !== "recordings") {
    field.push(value);
  }
};

const applyRestFilters = (restFilters, query, field) => {
  const fieldMapping = getFieldMapping(restFilters);
  let count = 0;
  
  Object.entries(restFilters).forEach(([key, value]) => {
    if (fieldMapping[key]) {
      if (count > 0) {
        query += " AND";
      }
      if (key === 'contactNumber' && (UUID_REGEX.test(value?.trim()) || NUMERIC_CONTACTID_REGEX.test(value?.trim()))) {
        // ai_generated_code: push UUID twice to match ContactId and InitialContactId placeholders
        field.push(value, value);
      } else {
        processFilterValue(key, value, field);
      }
      query += ` ${fieldMapping[key]}`;
      count++;
    }
  });
  
  return query;
};

const buildDynamicQuery = async (validatedData, supervisorId) => {
  const basicquery = `SELECT DISTINCT CD.ContactId, CD.ThreadId, CD.Channel, CD.InitiationMethod, CD.InitialContactId, CD.ContactAddress, CD.InitiationTimestamp, 
    CD.QueueName, CD.UserId, CD.QueueDuration, CD.Feedback, CD.DNIS, CD.RecordingId, ET.Deleted AS IsDeleted, ET.subject AS EmailSubject,
    (COALESCE(CD.AgentInteractionDuration, 0) + COALESCE(CD.ACW, 0) + COALESCE(CD.CustomerHoldDuration, 0)) AS Duration , CD.SubType, CD.EmailSubject AS EmailContactSubject FROM Reporting_Call_Detail CD`;
  
  let field = [];
  let query = ` LEFT OUTER JOIN Email_Thread ET ON CD.ThreadId = ET.ThreadId`;
  
  if (!validatedData.filters || Object.keys(validatedData.filters).length === 0) {
    return { basicquery, query: query + " ", field };
  }
  
  const filters = validatedData.filters;
  const { tags, wrapups, agents, ...restFilters } = filters;
  
  const tempquery = await buildQuery(tags, wrapups, agents, supervisorId, query, field);
  query = appendWhereClause(query, tempquery, filters);
  query = applyRestFilters(restFilters, query, field);
  
  return { basicquery, query, field };
};

exports.handler = async (event, context, callback) => {
  const response = rds.response;
  try {
    const UserId = event.headers.userid || event.headers.Userid;
    const body = parseRequestBody({ ...event.queryStringParameters });
    
    const schema = fetchSchema();
    const requestData = schema.validate({ ...body });
    
    if (requestData.error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload.", requestData.error.details);
    }
    
    conDB = await rds.createConnectionwithDB(UserId, true, 'IQ');
    const validatedData = requestData.value;
    console.log("Request Payload: ", validatedData);
    
    const supervisorId = getSupervisorId(validatedData, event);
    const { basicquery, query, field } = await buildDynamicQuery(validatedData, supervisorId);
    
    const Response = await executeQuery(conDB, basicquery, query, field, validatedData);
    await rds.endConnection(conDB);
    response.statusCode = 200;
    response.body = JSON.stringify(Response);
    callback(null, response);
  } catch (error) {
    console.log('Error to get IE data from DB', { error, event });
    if (conDB) {
      await rds.endConnection(conDB);
    }
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify({message: "Internal Server Error!"});
    callback(null, response);
  }
};

function fetchSchema() {
  return Joi.object({
    username: Joi.string().required(),
    userrole: Joi.string().valid("supervisor", "admin").insensitive(true),
    offSet: Joi.number().integer().default(0),
    max: Joi.number().integer().min(1).default(50),
    filters: Joi.object({
      channels: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
      segments: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
      callDirection: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
      feedbackScoreMin: Joi.number().integer(),
      feedbackScoreMax: Joi.number().integer(),
      DurationFrom: Joi.number().integer(),
      DurationTo: Joi.number().integer(),
      startDate: Joi.date().required(),
      endDate: Joi.date().greater(Joi.ref("startDate")).required(),
      agents: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
      customerName: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),

      contactNumber: Joi.alternatives().try(
        Joi.string().email().invalid(/[!#$%^&*(),.?":{}|<>]/),
        Joi.string().pattern(/^\+?\d{4,20}$/).invalid(/[!@#$%^&*(),.?":{}|<>]/),
        Joi.string().pattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
      ),
      wrapups: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
      tags: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
      recordings: Joi.boolean(),
      queues: Joi.string().custom(
        sqlInjectionValidator,
        "SQL injection prevention"
      ),
    }).required(),
  }).unknown(false);
}

const filterCheck = (filters) => {
  const desiredKeys = ["tags", "wrapups", "agents"];
  const keys = Object.keys(filters);

  for (const key of keys) {
    if (!desiredKeys.includes(key)) {
      return true;
    }
  }

  return false;
};

const addTagConditions = (conditions, parameters, tags) => {
  if (tags) {
    conditions.push(`T.Name IN (?)`);
    parameters.push(tags.split(','));
  }
};

const addWrapupConditions = (conditions, parameters, wrapups) => {
  if (wrapups) {
    conditions.push(`W.Name IN (?)`);
    parameters.push(wrapups.split(','));
  }
};

const addAgentConditions = (conditions, parameters, agents) => {
  if (agents) {
    conditions.push(`U.UserId IN (?)`);
    parameters.push(agents.split(','));
  }
};

const addSupervisorConditions = async (conditions, parameters, supervisorId) => {
  if (supervisorId) {
    const hierarchyIDs = await getSupervisorHierarchyId(supervisorId);
    if (hierarchyIDs.length) {
      conditions.push(` U.UserHierarchyGroupId IN (?)`);
      parameters.push(hierarchyIDs);
    }
  }
};

const addJoinClauses = (query, tags, wrapups, agents, supervisorId) => {
  if (tags) {
    query += `
      JOIN Contact_Tag CT ON CD.ContactId = CT.ContactId
      JOIN Tag T ON CT.TagId = T.TagId
    `;
  }
  if (wrapups) {
    query += `
      JOIN Contact_Wrapup CW ON CD.ContactId = CW.ContactId
      JOIN Wrapup_Codes W ON CW.WrapupId = W.WrapupId
    `;
  }
  if (agents || supervisorId) {
    query += `
      JOIN Users U ON CD.UserId = U.UserId
    `;
  }
  return query;
};

const buildQuery = async (tags, wrapups, agents, supervisorId, query, field) => {
  const conditions = [];
  const parameters = [];
  
  addTagConditions(conditions, parameters, tags);
  addWrapupConditions(conditions, parameters, wrapups);
  addAgentConditions(conditions, parameters, agents);
  await addSupervisorConditions(conditions, parameters, supervisorId);
  
  query = addJoinClauses(query, tags, wrapups, agents, supervisorId);
  
  if (conditions.length > 0) {
    query += " WHERE " + conditions.join(" AND ");
    field.push(...parameters);
  }
  return query;
}

const sqlInjectionValidator = (value, helpers) => {
  const allowedCharsRegex = /^[a-zA-Z0-9 !@£^='~¬#$%&()*+_:;<>.?,\\[\]-]+$/;
  if (allowedCharsRegex.test(value)) {
    return value;
  }
  console.log('INVALID VALUE : ', value);
  return helpers.error("any.invalid");
};

const executeQuery = async (conDB, basicquery, query, field, validatedData) => {
  let obj = {};
  query += " LIMIT 1001";
  query = basicquery + query;
  console.log("Dynamic query:", query);
  const fetchDataFromDB = await rds.getRecordFromRDS(conDB, query, field);
  fetchDataFromDB.sort((a, b) => new Date(b.InitiationTimestamp) - new Date(a.InitiationTimestamp));
  let finalResp = fetchDataFromDB.length > 0 ? await getAgentNames(conDB, fetchDataFromDB) : [];
  obj.data = finalResp;
  obj.total = finalResp.length;
  return obj;
};

async function getAgentNames(conDB, interactions) {
  const userIds = interactions.map(r => r.UserId);
  const query = 'SELECT UserId, FirstName, LastName FROM Users WHERE UserId IN (?)';
  const users = await rds.getRecordFromRDS(conDB, query, [userIds]);
  return setAgentNameInData(users, interactions);
}

function setAgentNameInData(users, interactions) {
  for (const interaction of interactions) {
    const user = users.find(r => r.UserId == interaction.UserId);
    if (user) {
      interaction['UserName'] = user.FirstName + ' ' + user.LastName;
    }
    
    // Set EmailSubject from EmailContactSubject when SubType is connect:Email
    if (interaction.SubType === 'connect:Email' && interaction.EmailContactSubject) {
      interaction.EmailSubject = interaction.EmailContactSubject;
    }
  }
  return interactions;
}

const getSupervisorHierarchyId = async (supervisorId) => {
  const query = `
    SELECT HP.HierarchyId
    FROM Hierarchy_Path HP
    JOIN Users UP ON HP.ParentId = UP.UserHierarchyGroupId
    WHERE UP.UserId = ?
  `;
  const result = await rds.getRecordFromRDS(conDB, query, [supervisorId]);

  // If no results found, return an empty array or handle as needed
  return result.length > 0 ? result.map(row => row.HierarchyId) : [];
}