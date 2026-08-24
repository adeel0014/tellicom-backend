const rds = require("rds");

exports.handler = async (event,context,callback) => {
    const UserId = (event.headers && (event.headers.userid || event.headers.Userid));
    
    // eslint-disable-next-line prefer-const
    let response = rds.response;

   const conDB = await rds.createConnectionwithDB(UserId,true,'IQ');
   try {
        const query = `SELECT * FROM ForwardedEmailAddresses WHERE IsDeleted = 0`;
        const result = await rds.getRecordFromRDS(conDB, query, []);
            if(result && result.length > 0){
                response.statusCode = 200;
                response.body = JSON.stringify({result});
            }
            else{
                response.statusCode = 200;
                response.body = JSON.stringify({result, message: 'No data found'});
            }
  } catch (error) {
        console.log("Error in getting forward emails:",{error, userId: event.headers?.userid || null});
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
  }
  finally{
    if(conDB){
        await rds.endConnection(conDB);
        }
    }
    //return response; 
    callback(null,response);
};
