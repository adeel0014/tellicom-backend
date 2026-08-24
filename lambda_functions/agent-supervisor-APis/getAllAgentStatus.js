const rds = require("rds");

exports.handler = async function (event, context, callback) {
    const response = rds.response;
    try {
        const getUserFromUsersTable = `SELECT 
            us.UserId,
            CONCAT_WS(" ", us.FirstName, us.LastName) AS Name,
            us.UserName,
            ued.EventTimeStamp,
            GROUP_CONCAT(DISTINCT sf.SecurityProfileName ORDER BY sf.SecurityProfileId SEPARATOR ', ') AS SecurityProfileName,
            IFNULL(ued.CurrentContactState, ued.CurrentState) AS currentState
            FROM Users us 
            INNER JOIN User_Event_Detail_Realtime ued ON us.UserId = ued.UserId
            LEFT JOIN Security_Profile sf ON FIND_IN_SET(sf.SecurityProfileId, us.SecurityProfileIds)
            WHERE us.UserId IS NOT NULL
            AND us.UserId <> ''
            GROUP BY us.UserId, us.FirstName, us.LastName, us.UserName, ued.EventTimeStamp, IFNULL(ued.CurrentContactState, ued.CurrentState)`;
        const conDB = await rds.createConnectionwithDB(event.headers.userid, true);
        const result = await rds.getRecordFromRDS(conDB, getUserFromUsersTable);
        await rds.endConnection(conDB);

        response.statusCode = 200;
        response.body = JSON.stringify(result);
    }
    catch (error) {
        console.log("Error while getting agents status:", { error, userId: event.headers.userid });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
    }
    finally {
        callback(null, response);
    }
};
