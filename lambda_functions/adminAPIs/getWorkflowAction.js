const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log('event', event);

    const UserId = event.headers.userid || event.headers.Userid;
    console.log("UserId", UserId);
    const id = event.pathParameters.id;
    let sql = `SELECT Id,Name,Description,Type,BrowseURL,Title,CreatedBy,CreatedDate,UpdatedBy,UpdatedDate, Channel AS Channels FROM Action where Id=?;`;
    let conDB;
    let response = rds.response;
    try {
        conDB = await rds.createConnectionwithDB(UserId, true);
    }
    catch (err) {
        response.statusCode = 401;
        response.body = JSON.stringify({
            statusCode: 401,
            message: "Unauthorized action"
        });
    }

    try {
        if (id) {
            let action = await rds.getRecordFromRDS(conDB, sql, [id]);
            if (action.length > 0) {
                console.log("Action found", action);
                response.statusCode = 200;
                response.body = JSON.stringify(action);
            }
            else {
                console.log("action not found");
                response.statusCode = 404;
                response.body = JSON.stringify({
                    statusCode: 404,
                    message: "Action not found"
                });
            }
        }
        else {
            response.statusCode = 400;
            response.body = JSON.stringify({
                statusCode: 400,
                message: "Invalid id"
            });
        }
    }
    catch (err) {
        response.statusCode = 500;
        response.body = JSON.stringify({
            statusCode: 500,
            message: "Internal Server error"
        });
    }
    finally {
        console.log("ending database connection")
        await rds.endConnection(conDB);
        console.log("Connection ended")
        callback(null, response);
    }
}
