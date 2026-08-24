const rds = require("rds");

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("Events:", event);

    let UserId = event.headers.userid || event.headers.Userid;
    let response = rds.response;

    /////////////////////////////////////////////////////////////////////////////

    let FavouriteType = event.queryStringParameters.favouriteType;

    const agentId = event["requestContext"]["authorizer"]["agentId"];
    console.log({ agentId });

    let conDB = await rds.createConnectionwithDB(UserId, true);
    let Contacts = [];
    try {
        let sql = `Select UserId, ContactId from Favourite_Contacts where UserId = ?`;
        let field = [agentId, FavouriteType];
        const result = await rds.getRecordFromRDS(conDB, sql, field);
        console.log({Favourites:result});
        if (result.length > 0) {
            for (const item of result) {
                Contacts.push({
                    AgentId: item.UserId,
                    FavouriteId: item.ContactId,
                });
            }
            response.statusCode = 200;
            response.body = JSON.stringify(Contacts);
        }
        else {
            response.statusCode = 200;
            response.body = JSON.stringify([]);
        }
    }
    catch (error) {
        console.log({
            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }
};
