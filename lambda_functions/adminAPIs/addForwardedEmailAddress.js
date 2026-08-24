const rds = require("rds");

exports.handler = async (event, context, callback) => {
    
    console.log({event});
    const UserId = (event.headers && (event.headers.userid || event.headers.Userid));
    
    const data = JSON.parse(event.body);
    
    const EmailAddress = data.emailAddress;
    const CreatedBy = data.createdBy;
    
    // eslint-disable-next-line prefer-const
    let response = rds.response;

   if (!validateEmail(EmailAddress)) {
     return {
       statusCode: 400,
       body: 'Invalid email format. Please enter a valid email address',
     };
   }
   
   const conDB = await rds.createConnectionwithDB(UserId,true);
   try {
        const countQuery = `SELECT COUNT(*) FROM ForwardedEmailAddresses WHERE IsDeleted = 0`;
        const countResult = await rds.getRecordFromRDS(conDB, countQuery, []);
        
        if(countResult[0]['COUNT(*)'] < 50){
            const query1 = `SELECT * FROM ForwardedEmailAddresses WHERE EmailAddress = ? AND IsDeleted = 0`;
            const result = await rds.getRecordFromRDS(conDB,query1,[EmailAddress]);
        if(result && result.length>0){
            response.statusCode = 400;
            response.body = JSON.stringify({ message: `this ${EmailAddress} already exists`,isExist:true});
        }else{
            const query = `INSERT INTO ForwardedEmailAddresses (EmailAddress,CreatedBy) VALUES(?,?)`;
            const dbResult = await rds.getRecordFromRDS(conDB, query, [EmailAddress,CreatedBy]);
            if(dbResult){
                response.statusCode = 200;
                response.body = JSON.stringify({message: "Forwarded Email Address Inserted Successfully!"});
                }
            }
        }else{
            response.statusCode = 400;
            response.body = JSON.stringify({ message: `You can not add more than 50 forwarded email addresses`});
        }
    }catch (error) {
        console.error(error);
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

function validateEmail(email) {
    const regexp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regexp.test(email);
}
