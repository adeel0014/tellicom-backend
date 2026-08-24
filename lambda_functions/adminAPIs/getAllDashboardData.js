const rds = require("rds");
exports.handler = async (event, context, callback) => {
    let resp = rds.response;
    console.log('queryStringPermater:', event.queryStringParameters);
    let dashboardId = event.queryStringParameters.dashboardId;

    const UserId = event.headers.userid || event.headers.Userid;
    if (!UserId) {
        console.log("user not found ", UserId);
        resp.statusCode = 404;
        resp.body = JSON.stringify({ message: "User not found" });
    }
    else {
        resp = await getAllData(resp, UserId, dashboardId)
    }
    callback(null, resp)
};

async function getAllData(resp, UserId, dashboardId) {
    try {
        const conDB = await rds.createConnectionwithDB(UserId, true);
        const query = `SELECT * FROM DashboardTab WHERE DashboardId = ?`
        const result = await rds.getRecordFromRDS(conDB, query, [dashboardId]);
        await rds.endConnection(conDB);
        resp.statusCode = 200;
        resp.body = JSON.stringify(result);
    }
    catch (error) {
        console.log("Error in getting dashboard data", {UserId, dashboardId, error});
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify(error);
    }
    return resp;
}
