const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("EVENT ", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const eventData = event.body;
  const response = rds.response;
  const agentId = eventData?.agentId;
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
      userNames.push(eventData?.userName);
    }

    // Get the current date and time in Pacific/Kanton timezone (UTC+13)
    const now = new Date();
    const pacificKantonOffset = 13; // Pacific/Kanton is UTC+13
    now.setHours(now.getHours() + pacificKantonOffset); // Adjust to Pacific/Kanton

    // Calculate the date range for the last 7 days
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - 6); // 6 days ago

    // Prepare the stats query, common for both cases
    const placeholders = userNames.map(() => "?").join(",");
    const statsQuery = `
       SELECT JSON_OBJECT(
    'Handled', JSON_OBJECT(
        'Sunday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Sunday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Monday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Monday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Tuesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Tuesday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Wednesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Wednesday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Thursday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Thursday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Friday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Friday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Saturday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Saturday' AND Status = 'complete' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END)
    ),
    'Assigned', JSON_OBJECT(
        'Sunday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Sunday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Monday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Monday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Tuesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Tuesday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Wednesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Wednesday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Thursday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Thursday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Friday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Friday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END),
        'Saturday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Saturday' AND (SendType IS NULL OR SendType NOT IN ('REPLY', 'FORWARD')) THEN 1 ELSE 0 END)
    ),
    'Replied', JSON_OBJECT(
        'Sunday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Sunday' AND SendType = 'REPLY' THEN 1 ELSE 0 END),
        'Monday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Monday' AND SendType = 'REPLY' THEN 1 ELSE 0 END),
        'Tuesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Tuesday' AND SendType = 'REPLY' THEN 1 ELSE 0 END),
        'Wednesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Wednesday' AND SendType = 'REPLY' THEN 1 ELSE 0 END),
        'Thursday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Thursday' AND SendType = 'REPLY' THEN 1 ELSE 0 END),
        'Friday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Friday' AND SendType = 'REPLY' THEN 1 ELSE 0 END),
        'Saturday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Saturday' AND SendType = 'REPLY' THEN 1 ELSE 0 END)
    ),
    'Forward', JSON_OBJECT(
        'Sunday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Sunday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END),
        'Monday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Monday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END),
        'Tuesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Tuesday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END),
        'Wednesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Wednesday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END),
        'Thursday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Thursday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END),
        'Friday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Friday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END),
        'Saturday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Saturday' AND SendType = 'FORWARD' THEN 1 ELSE 0 END)
    ),
    'Transferred', JSON_OBJECT(
        'Sunday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Sunday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END),
        'Monday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Monday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END),
        'Tuesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Tuesday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END),
        'Wednesday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Wednesday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END),
        'Thursday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Thursday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END),
        'Friday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Friday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END),
        'Saturday', SUM(CASE WHEN DAYNAME(ActivityTime) = 'Saturday' AND InitiationMethod = 'TRANSFER' THEN 1 ELSE 0 END)
    )
  ) AS WeeklyStats
  FROM Omningage.Email_Activity
  WHERE AgentName IN (${placeholders})
  AND  ActivityTime >= ? AND ActivityTime <= ?
    `;

    // Execute the query with userNames and date parameters
    const statsResult = await rds.getRecordFromRDS(conDB, statsQuery, [...userNames, startDate.toISOString(), now.toISOString()]);
    console.log("Stats Result: ", statsResult);

    // Return the result
    response.statusCode = 200;
    response.body = statsResult;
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
