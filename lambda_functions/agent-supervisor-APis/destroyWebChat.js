const rds = require('rds');
exports.handler = async (event, context, callback) => {

    console.log("Event Body", event.body);
    
    let response = rds.response;
    try {
        response.statusCode = 200;
    }
    catch (error) {
        console.log("Error in destroy web chat", error);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        response.body = JSON.stringify({message:"Record deleted successfully"});
        callback(null,response);
    }
};