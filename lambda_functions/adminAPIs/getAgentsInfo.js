const rds = require("rds");

exports.handler = async function (event, context, callback) {
    const response = rds.response;
    try {
        const userId = event.headers.userid || event.headers.Userid;
        const source = event.queryStringParameters?.source;

        const data = await fetchAgentsInfo(userId, source);
        response.statusCode = 200;
        response.body = JSON.stringify(data);
        callback(null, response);

    } catch (error) {
        console.log("Error in getting agent information", { error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify({ error: error.message || "Internal server error." });
        callback(null, response);
    }
};

/**
 * Fetches agent information based on source parameter
 */
const fetchAgentsInfo = async (userId, source) => {
    try {
        let sql;
        if (source === "AI") {
            // Return only agents that do NOT exist in Permission_Associations with ObjectType = 'AGENT'
            sql = `
                SELECT u.UserId, u.UserName, u.FirstName, u.LastName 
                FROM Users u
                WHERE u.isDeleted = 0
                AND NOT EXISTS (
                    SELECT 1 
                    FROM Permission_Associations pa 
                    WHERE pa.ObjectId = u.UserId 
                    AND pa.ObjectType = 'AGENT'
                )
                `;
        } else {
            // Default behavior (source === "IE" or any other value)
            // Return all agents
            sql = `SELECT UserId, UserName, FirstName, LastName FROM Users WHERE isDeleted = 0`;
        }
        const conDB = await rds.createConnectionwithDB(userId, true);
        const data = await rds.getRecordFromRDS(conDB, sql, []);
        await rds.endConnection(conDB);
        return data;
    } catch (error) {
        console.log("Error while fetching agents info:", { error, userId, source });
        throw error;
    }
};