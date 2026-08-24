const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = async (event, context, callback) => {
    console.log({ event });
    let startDateTime = event?.queryStringParameters?.startDateTime ? event.queryStringParameters.startDateTime : null;
    let endDateTime = event?.queryStringParameters?.endDateTime ? event.queryStringParameters.endDateTime : null;
    let userRole = event.queryStringParameters.userRole ? event.queryStringParameters.userRole : null;
    let userList = event.queryStringParameters.userList ? event.queryStringParameters.userList : null;
    let response = rds.response;
    let conDB;
    console.log('Event', event);
    let connectCustomerId = event.headers.userid
    console.log({ connectCustomerId });
    let Response = [];
    try {
        conDB = await rds.createConnectionwithDB('omningage', false);
        let sqlQuery = `CALL AgentConsumptionDetail('${startDateTime}','${endDateTime}','${userList}','${userRole}','${connectCustomerId}')`;
        console.log("Sql Query: ", sqlQuery);
        const result = await rds.getRecordFromRDS(conDB, sqlQuery,[]);
        console.log({ result });
        if (result.length > 0) {
            for (const item of result[0]) {
                console.log(item);
                Response.push({
                    UserRole: item.UserRole,
                    UserName: item.UserName,
                    CurrentStartTime: item.CurrentStartTime,
                    Duration: item.Duration,
                });
            }
            response.statusCode = 200;
            response.body = JSON.stringify(Response);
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
        callback(null, response);
    }
};