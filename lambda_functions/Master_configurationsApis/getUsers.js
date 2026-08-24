const rds = require("rds");

exports.handler = async (event, context, callback) => {

    console.log("E", event);
    let UserId = event.pathParameters.customerid;
    let response = rds.response;

    /////////////////////////////////////////////////////////////////////////////
    let conDB = await rds.createConnectionwithDB('omningage', false);
    let Response = [];

    let selectUsers = `select UserName,UserRole,UserId
from ${UserId}_Login_Logout_Event LLE
where LLE.StartDateTime = (Select MAX(LLEE.StartDateTime)
from UserAccounts.${UserId}_Login_Logout_Event LLEE
where LLEE.UserName = LLE.UserName)`;
    console.log(selectUsers);
    try {
        let users = await rds.getRecordFromRDS(conDB, selectUsers, [UserId])
        console.log({ users });
        for (const item of users) {
            Response.push({
                UserName: item.UserName,
                SecurityProfileName: item.UserRole == "Supervisor" ? "CallCenterManager" : item.UserRole,
                UserId: item.UserId
            })
        }
        response.statusCode = 200;
        response.body = JSON.stringify(Response)
    }
    catch (error) {
        console.log({
            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({
            response
        });
        callback(null, response);
    }

    finally {
        console.log("Ending Connection Now", conDB.threadId);
        await rds.endConnection(conDB);
        console.log("Connection Ended Successfully");
        callback(null, response);
    }
};
