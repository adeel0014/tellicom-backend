const rds = require("rds");
const moment = require('rds/node_modules/moment-timezone');

exports.handler = async (event, context, callback) => {
  console.log("EVENT ", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const eventData = event.body;
  const response = rds.response;
  const agentId = event["requestContext"]["authorizer"]["agentId"];
  const username = event["requestContext"]["authorizer"]["userName"];
  let conDB;

  try {
    // Establish a connection with the RDS database
    conDB = await rds.createConnectionwithDB(UserId, true);
    if (!conDB) {
      throw new Error("Failed to establish database connection.");
    }
    console.log("Connection established successfully");

    let userNames = [];
    if (eventData?.role === "supervisor") {
      // Fetch user names from the database
      const query = `
        SELECT UserName FROM Users 
        WHERE isDeleted = 0 
        AND UserHierarchyGroupId IN (
          SELECT DISTINCT HierarchyId 
          FROM Hierarchy_Path 
          WHERE ParentId = (
            SELECT UserHierarchyGroupId FROM Users WHERE UserId = ?
          )
        )`;
      const result = await rds.getRecordFromRDS(conDB, query, [agentId]);

      // Populate userNames array
      result.forEach(user => {
        userNames.push(user.UserName);
      });

    } else {
      // If not a supervisor, use the agentId directly
      userNames.push(username);
    }

    const {startOfDay, endOfDay} = await getDayRange(conDB);
    // Prepare the stats query, common for both cases
    const placeholders = userNames.map(() => "?").join(",");
    const statsQuery = `
     SELECT 
    COUNT(CASE 
        WHEN Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 
    END) AS CompletionRate,
    COUNT(CASE 
        WHEN (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 
    END) AS Assigned,
    COUNT(CASE 
        WHEN SendType = 'FORWARD' THEN 1 
    END) AS ForwardRate,
    COUNT(CASE 
        WHEN InitiationMethod = 'TRANSFER' THEN 1 
    END) AS TransferRate
    FROM Omningage.Email_Activity
    WHERE AgentName IN (${placeholders})
    AND ActivityTime >= ? AND ActivityTime <= ?
    `;

    // Execute the query with userNames and date parameters
    const statsResult = await rds.getRecordFromRDS(conDB, statsQuery, [...userNames, startOfDay, endOfDay]);
    console.log("Stats Result: ", statsResult);

    // Return the result
    response.statusCode = 200;
    response.body = JSON.stringify(statsResult);
    callback(null, response);
  } catch (error) {
    console.error("Error occurred: ", error);
    response.statusCode = 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  } finally {
    // Ensure the database connection is closed
    if (conDB) {
      await rds.endConnection(conDB);
    }
  }
};


async function getDayRange(conDB) {
  const timezone = await rds.getTimezone(conDB);
  console.log('Timezone:', timezone);

  // Get the start and end of the current day in the Pacific/Kanton timezone and format without offset
  const startOfDay = moment.tz(timezone).startOf('day').format('YYYY-MM-DDTHH:mm:ss');
  const endOfDay = moment.tz(timezone).endOf('day').format('YYYY-MM-DDTHH:mm:ss');

  console.log('Start of Day:', startOfDay);
  console.log('End of Day:', endOfDay);

  return { startOfDay, endOfDay };
}