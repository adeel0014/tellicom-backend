const rds = require("rds");

exports.handler = async (event, context, callback) => {

    const userId = event.headers.userid || event.headers.Userid;
    console.log('queryStringParamater: ', event.queryStringParameters);
    let userName = event.queryStringParameters.userName;
    let response = rds.response
    try {
        let res = await getFilters(userName, userId);
        response.statusCode = 200;
        response.body = JSON.stringify(res);

    }
    catch (error) {
        console.log("Error in getting favourite filters:",{error, userId: event.headers?.userid || null,userName:event.queryStringParameters.userName || null});
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
       

    }
    finally {
        
        callback(null, response);
    }
};

async function getFilters(userName, userId){
    if (!userName) {
        console.log("user name not found");
        let error = new Error();
        error.status = 403;
        error.message = "cannot access without username";
        throw (error);
    }
    else{
        let query = `SELECT * FROM IE_Favourite_Filters where UserName = ?`
        let con = await rds.createConnectionwithDB(userId, true);
        let result = await rds.getRecordFromRDS(con, query,[userName]);
        await rds.endConnection(con);   
        return result;
    }

}