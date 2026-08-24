const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {
    console.log({ event });
    let customerId = event.headers.userid;
    const eventBody = JSON.parse(event.body);
    let startDateTime = event && eventBody.startDateTime ? eventBody.startDateTime : null;
    let endDateTime = event && eventBody.endDateTime ? eventBody.endDateTime : null;

    let userRole = eventBody.userRole ? eventBody.userRole : null;
    let userList = eventBody?.userList ? eventBody?.userList : null;
    let response = rds.response;
    let conDB;

    let aesDecrypt;

    console.log('Event', event);
    aesDecrypt = CryptoJS.AES.decrypt(customerId, 'awslambda-aes-encryption-key');
    aesDecrypt = aesDecrypt.toString(CryptoJS.enc.Utf8);
    let connectCustomerId = event.headers?.userid ? aesDecrypt : process.env.customerID;
    console.log({ connectCustomerId });

    try {
        let Response = [];
        conDB = await rds.createConnectionwithDB('omningage', false);
        let sqlQuery = `SELECT Username, UserRole, MIN(login_time) LoginTime, SUM(Duration) Duration 
        FROM ( SELECT Username, UserRole, StartDateTime, login_time,
        TIMESTAMPDIFF(SECOND,login_time,StartDateTime) Duration 
        FROM ${connectCustomerId}_Login_Logout_Event WHERE Logout = 1 AND login_time >= ? AND StartDateTime <= ? 
        AND CASE WHEN FIND_IN_SET('Admin',?) 
        THEN FIND_IN_SET(UserRole,COALESCE('Admin',UserRole)) OR (FIND_IN_SET(Username,COALESCE(?,Username)) 
        AND FIND_IN_SET(UserRole,COALESCE(?,UserRole))) 
        ELSE FIND_IN_SET(Username,COALESCE(?,Username)) AND 
        FIND_IN_SET(UserRole,COALESCE(?,UserRole)) END 
        AND FIND_IN_SET(Username,COALESCE(NULL,Username)) ) as SubQuery 
        GROUP BY Username, UserRole`;
        let field = [startDateTime, endDateTime, userRole,userList, userRole, userList,userRole,userList];
        console.log("Sql Query: ", sqlQuery);
        const result = await rds.getRecordFromRDS(conDB, sqlQuery, field);
        console.log({ result });
        if (result.length > 0) {

            for (const item of result) {
                console.log(item);
                Response.push({
                    UserRole: item.UserRole,
                    UserName: item.Username,
                    CurrentStartTime: item.LoginTime,
                    Duration: item.Duration,


                });
            }
            console.log({ Response })
            response.statusCode = 200;
            response.body = JSON.stringify(Response);
        }
        else {
            response.statusCode = 204;
            response.body = JSON.stringify({ message: "No data found" });
        }

    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);

    }
    finally {
        await rds.endConnection(conDB);
        console.log({ response })
        callback(null, response);

    }
};
