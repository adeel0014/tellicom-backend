const rds = require('rds');



exports.handler = async (event) => {
    console.log('Events:', event);
    const UserId = event.body ? JSON.parse(event.body).userid : event.userId;
    console.log({ UserId })
    let Response
    const conB = await rds.createConnectionwithDB(UserId, true);
    const timezone = await rds.getTimezone(conB)
    const timeNow = await rds.formatTimezone(timezone, new Date());
    console.log({ timeNow })
    const notifications = `SELECT * FROM Announcements where StartDateTime <= ? and ExpiryDateTime >= ?`;
    try {
        const notificationResp = await rds.getRecordFromRDS(conB, notifications, [timeNow, timeNow]);
        console.log({ notificationResp });
        Response = {
            statusCode: 200,
            body: JSON.stringify({ data: notificationResp, action: "getNotifications" })
        };
        
    }
    catch (err) {
        const errorMsg = 'An error occurred while getting notification data from the Database!';
        Response = {
            statusCode: 501,
            message: errorMsg,
            body: JSON.stringify(err)
        };
        
    }
    finally {
        if (conB) {
            await rds.endConnection(conB);
        }
    }
    return Response;
};
