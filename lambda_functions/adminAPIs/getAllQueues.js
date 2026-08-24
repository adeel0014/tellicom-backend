const rds = require("rds");
 
const PERMISSION_BY_SOURCE = {
    aisuggestion: "AI_SUGGESTION_ACCESS",
    aicontext: "AI_CONTEXT_ACCESS"
};
 
exports.handler = async (event, context, callback) => {
    const response = rds.response;
    try {
        const userId = event.headers.userid || event.headers.Userid;
        const source = event.queryStringParameters?.source;
        const permissionName = PERMISSION_BY_SOURCE[source];
 
        let data;
        if (permissionName) {
            data = await getAllQueuesByPermission(userId, permissionName);
        } else {
            data = await getAllQueuesIE(userId);
        }
        response.statusCode = 200;
        response.body = JSON.stringify(data);
        callback(null, response);
 
    } catch (error) {
        console.log("Error in getting queues", { error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify({ error: error.message || "Internal server error." });
        callback(null, response);
    }
};
 
/**
 * IE flow - Returns all standard queues (existing logic)
 */
const getAllQueuesIE = async (userId) => {
    try {
        const queryToFetchQueues = `
        SELECT QueueId, QueueName
        FROM Queue_Detail
        WHERE QueueType = 'STANDARD'
        AND isDeleted = 0
        AND QueueName IS NOT NULL
        AND QueueId IS NOT NULL
        `;
        const conDB = await rds.createConnectionwithDB(userId, true);
        const data = await rds.getRecordFromRDS(conDB, queryToFetchQueues, []);
        await rds.endConnection(conDB);
        return data;
    } catch (error) {
        console.log("Error while fetching queues (IE):", { error, userId });
        throw error;
    }
};
 
/**
 * AI Suggestion / AI Context flow - Returns queues NOT associated with the given permission
 * (AI_SUGGESTION_ACCESS for "aisuggestion", AI_CONTEXT_ACCESS for "aicontext")
 */
const getAllQueuesByPermission = async (userId, permissionName) => {
    try {
        // No DISTINCT in SQL — duplicates (one row per QueueRoutingProfile pairing)
        // are filtered in JS below. The NOT EXISTS uses a scalar subquery on
        // Permissions.Name so MySQL can hit the
        // uk_permission_object (PermissionId, ObjectType, ObjectId) index directly.
        const queryToFetchQueues = `
            SELECT qrp.QueueId, qd.QueueName
            FROM Queue_Routing_Profile qrp
            INNER JOIN Queue_Detail qd ON qrp.QueueId = qd.QueueId
            WHERE qd.QueueType = 'STANDARD'
              AND qd.isDeleted = 0
              AND qrp.isDeleted = 0
              AND qd.QueueName IS NOT NULL
              AND qrp.QueueId IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1
                  FROM Permission_Associations pa
                  WHERE pa.PermissionId = (SELECT Id FROM Permissions WHERE Name = ?)
                    AND pa.ObjectType = 'QUEUE'
                    AND pa.ObjectId = qrp.QueueId
              )
        `;
        const conDB = await rds.createConnectionwithDB(userId, true);
        const rows = await rds.getRecordFromRDS(conDB, queryToFetchQueues, [permissionName]);
        await rds.endConnection(conDB);
 
        // Deduplicate by QueueId at the JS level (replaces SQL DISTINCT).
        const uniqueQueues = new Map();
        for (const row of rows) {
            if (!uniqueQueues.has(row.QueueId)) {
                uniqueQueues.set(row.QueueId, row);
            }
        }
        return Array.from(uniqueQueues.values());
    } catch (error) {
        console.log("Error while fetching queues by permission:", { error, userId, permissionName });
        throw error;
    }
};
 
 