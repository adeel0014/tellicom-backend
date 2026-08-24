const rds = require("rds");

exports.handler = async (event, context, callback) => {

    console.log("Event : ", event);

    const userId = event.headers.userid || event.headers.Userid;
    let source = event.headers.source;
    console.log("source: ",source);

    let startDate = event.queryStringParameters.startDate;
    startDate = startDate + " " + '00:00:00';
    let endDate = event.queryStringParameters.endDate;
    endDate = endDate + " " + '23:59:59'
    let orgId = event.queryStringParameters.orgId ? event.queryStringParameters.orgId : null;
    let userName = event.queryStringParameters.userName ? event.queryStringParameters.userName : null;
    let contact = [];
    let response = rds.response;
    let sql;
    console.log({ startDate });
    console.log({ endDate });

    let conDB = await rds.createConnectionwithDB(userId, true,source);

    try {
        sql = `SELECT 
        osh.FromNumber,
        osh.ToNumber,
        osh.AgentId,
        osh.OrgId,
        osh.MessageBody,
        osh.MessageId,
        osh.MessageTime,
        o.Name
        FROM
        Outbound_Sms_History osh
        Left Outer Join Organization o ON o.Id = osh.OrgId
        WHERE
        DATE(osh.MessageTime) BETWEEN ? AND ?
        AND FIND_IN_SET(osh.OrgId, IFNULL(?, osh.OrgId))
        AND FIND_IN_SET(osh.AgentId, IFNULL(?, osh.AgentId))
        ORDER BY osh.MessageTime asc`
        
        let field =  [startDate, endDate, orgId, userName];
        console.log("Field : ", field)

        let result = await rds.getRecordFromRDS(conDB, sql, field);
        console.log("Result = ", result);

        if (result.length > 0) {
            for (const item of result) {
                contact.push({
                    "fromNumber": item.FromNumber,
                    "toNumber": item.ToNumber,
                    "userName": item.AgentId,
                    "orgId": item.OrgId,
                    "orgName": item.Name,
                    "message": item.MessageBody,
                    "datetime": item.MessageTime
                });
            }
        }
        response.statusCode = 200;
        response.body = JSON.stringify(contact);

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
        console.log("Ending Connection");
        rds.endConnection(conDB);
        callback(null, response);
    }
};
