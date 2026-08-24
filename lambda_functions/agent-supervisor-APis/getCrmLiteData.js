const rds = require("rds")

exports.handler = async (event, context, callback) => {
    console.lgo("event: ", event);
    const UserId = event.headers.userid || event.headers.Userid;
    console.log("userid: ", UserId);
    let response = rds.response;
    let conDB;
    try {
        conDB = await rds.createConnectionwithDB(UserId, true);
        let callingFunction = await getDataFromDB(conDB);
        console.log('callingFunction',callingFunction);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }
};

async function getDataFromDB(conDB, response) {
    let Response = [];
    let queryForData = `SELECT * FROM CrmLite_V2`;
    console.log({ queryForData });
    let resultForData = await rds.getRecordFromRDS(conDB, queryForData);
    if (resultForData.length > 0) {
        for (const item of resultForData) {
            Response.push(item);

        }
        response.statusCode = 200;
        response.body = JSON.stringify(Response);
    }

    else {
        response.statusCode = 404;
        response.body = JSON.stringify({ message: "Data is not retrieved" });
    }
    return response;
    
}
