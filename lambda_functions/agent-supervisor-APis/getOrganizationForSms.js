const rds = require("rds");

exports.handler = async (event, context, callback) => {

    const userId = event.headers.userid || event.headers.Userid;
    let res= [];

    console.log("Event = ", event);
    console.log("UserId = ", userId);

    let conDB = await rds.createConnectionwithDB(userId, true);

    let organization = `SELECT Name, Id FROM Organization;`;
    let result = await rds.getRecordFromRDS(conDB, organization);
    console.log({ result });

    try {
        rds.endConnection(conDB);
        console.log("Ending Connection With DB:", conDB.threadId);

    }

    catch (err) {
        console.log("Error in Ending Conection: ", conDB.threadId);
    }

    if (result.length > 0) {
        for (const item of result) {
            res.push({
                id: item.Id,
                name: item.Name
                
            });
        }

        callback(null, res);
    }
    else {
        callback(null, {
            status: 400,
            message: "No Organization Found",
            body: null,
        });
    }
};
