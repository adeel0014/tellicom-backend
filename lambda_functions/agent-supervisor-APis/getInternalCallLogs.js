const rds = require('rds');

exports.handler = async (event, context, callback) => {
  try {
    const userId = event.headers.userid;
    const agentId = event["requestContext"]["authorizer"]["agentId"];
    
    if (!userId) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, "userid header is required.");
    }
    
    if (!agentId) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.BAD_REQUEST_400, "agentId not found in JWT token.");
    }
    
    const callLogs = await getInternalCallLogs(userId, agentId);
    
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Internal call logs retrieved successfully.",
      callLogs
    );
  } catch (err) {
    console.error("Error retrieving internal call logs:", { error: err.message, stack: err.stack });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Failed to retrieve internal call logs."
    );
  }
};

const getInternalCallLogs = async (userId, agentId) => {
  let conDB = null;
  
  try {
    conDB = await rds.createConnectionwithDB(userId, true);
    
    const sql = `
      SELECT
        SenderName,
        ReceiverName,
        createdAt,
        Action,
        CallDuration,
        SenderId,
        ReceiverId,
        PeerId,
        agentId
      FROM InternalCallLogs
      WHERE agentId = ? OR SenderId = ? OR ReceiverId = ?
      ORDER BY createdAt DESC
      LIMIT 10
    `;
    
    const results = await rds.getRecordFromRDS(conDB, sql, [agentId, agentId, agentId]);
    await rds.endConnection(conDB);
    
    return results;
  } catch (error) {
    console.error('Error fetching internal call logs:', { error: error.message, userId, agentId });
    if (conDB) await rds.endConnection(conDB);
    throw error;
  }
};
