const rds = require("rds");
exports.handler = async function (event, context, callback) {
    const response = rds.response;
    const UserId = event.headers.userid || event.headers.Userid;
    try {
        const sql = `SELECT UserName, FirstName, LastName FROM Users`;
        const conDB = await rds.createConnectionwithDB(UserId, true);
        const data = await rds.getRecordFromRDS(conDB, sql, []);
        await rds.endConnection(conDB);
        response.statusCode = 200;
        response.body = JSON.stringify(data);
        callback(null, response);
    }
    catch (error) {
        console.log("Error while getting agent info:", { error, UserId });
        response.statusCode = 500;
        response.body = JSON.stringify({ message: "Internal Server Error!" });
        callback(null, response);
    }
};