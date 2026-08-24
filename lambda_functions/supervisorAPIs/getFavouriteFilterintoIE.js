const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log('event', event);
    const userId = event.headers.userid || event.headers.Userid;
    console.log("UserId", userId);
    
    let userName = event.queryStringParameters.userName;
    let response = rds.response
    try {
        let res = await getFilters(userName, userId);
        response.statusCode = 200;
        response.body = JSON.stringify(res);

    }
    catch (error) {
        console.log({            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
       

    }
    finally {

        console.log({ response });
        
        callback(null, response);
    }
};

async function getFilters(userName, userId){
    if (!userName) {
        console.log("in if");
        let error = new Error();
        error.status = 403;
        error.message = "cannot access without username";
        throw (error);
    }
    else{
        console.log("userName", userName);
        let query = `SELECT * FROM IE_Favourite_Filters where UserName = ?`
        let con = await rds.createConnectionwithDB(userId, true);
        let result = await rds.getRecordFromRDS(con, query,[userName]);
        await rds.endConnection(con);
        console.log("end connection ", con);
        
        return result;
    }

}