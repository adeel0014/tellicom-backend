const rds = require("rds");
exports.handler = async (event, context, callback) => {
    let resp = rds.response;
    console.log("EVENT: ", event);

    const UserId = event.headers.userid || event.headers.Userid;
    let username = event.queryStringParameters.username;
    if (!UserId || !username) {
        resp.statusCode = 404;
        resp.body = JSON.stringify({ message: "User not found" });
       
    }
    else {
        resp =  await getEmailDraftRecord(resp, UserId, username);
        
    }
    
    callback(null, resp);
    
}

async function getEmailDraftRecord(resp, UserId, username) {
    console.log("IN FUNCTION");
    try {
        
        let conDB = await rds.createConnectionwithDB(UserId, true);
        let query = `SELECT * FROM Email_Draft WHERE AgentUserName = ? `
        let result = await rds.getRecordFromRDS(conDB, query, [username]);
        await rds.endConnection(conDB);
        console.log("LENGTH: ", result.length);
            
        console.log("RESPONSE: ", result);
        resp.statusCode = 200;
        resp.body = JSON.stringify(result);
        
    }
    catch (error) {
        console.log({ error });
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify(error);
    }
    return resp;
}