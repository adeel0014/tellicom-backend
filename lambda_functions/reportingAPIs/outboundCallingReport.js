const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const rds = require("rds");
const lambda = new LambdaClient();

exports.handler = async (event, context, callback) => {
    console.log("Event = ", event);
    let response = rds.response;

    try {
        const { userid, source } = event.headers;

        const { startDateTime, endDateTime, orgId, agentId } = payload(event);
        const fetchingOffSetAndLimit = setOffSetAndLimit(event);
        console.log("downloadBit: ",event.queryStringParameters.downloadBit, typeof event.queryStringParameters.downloadBit);
        if (event.queryStringParameters.downloadBit && event.queryStringParameters.downloadBit == 'true') {
            console.log("in download bit function: ");
            const invokeLambdaData = {source, startDateTime, endDateTime, agentId, orgId, fetchingOffSetAndLimit};
            await invokeOutboundReportLambda(event, userid, invokeLambdaData);
            response.statusCode = 200;
            response.body = JSON.stringify({ status: 200, message: "Download started" });
            callback(null, response);
        }
        else {
            const resultOfQuery = await getRecordForManualOutbound(userid, source, startDateTime, endDateTime, orgId, agentId, fetchingOffSetAndLimit);
            let Contacts = [];
            
            if (resultOfQuery.length == 0) {
                response.statusCode = 204;
                response.body = JSON.stringify({ message: 'No Content' });
                console.log("empty result", response);
                callback(null, response);
            }
            else {
                Contacts = arrayManipulation(resultOfQuery.result);
                let finalResponse = {};
                finalResponse.statusCode = 200;
                finalResponse.Contacts = Contacts;
                finalResponse.count = resultOfQuery.resultOfCount[0] ? resultOfQuery.resultOfCount[0]['Count'] : 0;
                response.body = JSON.stringify(finalResponse);
                console.log({ response });
                callback(null, response);

            }

        }

    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);

    }
};

async function invokeOutboundReportLambda(event, userid, invokeLambdaData) {
    const {source, startDateTime, endDateTime, agentId, orgId, fetchingOffSetAndLimit} = invokeLambdaData;
    let body = {
        dateFormat: event.queryStringParameters.dateFormat,
        source: source,
        connectionId: event.queryStringParameters.connectionId,
        userid: userid,
        startDateTime: startDateTime,
        endDateTime: endDateTime,
        agentId: agentId,
        orgId: orgId,
        fetchingOffSetAndLimit
    };
    console.log({body});
    const params = {
        FunctionName: process.env.downloadOutboundCallingReport,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(body))
    };
    const command = new InvokeCommand(params);
    await lambda.send(command);
}

function arrayManipulation(result) {
    const contacts = result.map(item => ({
        StartTime: item.InitiationTimestamp,
        CallingNumber: item.ContactAddress,
        Agent: item.UserName,
        CalledNumber: item.DNIS,
        CallDuration: item.AgentInteractionDuration + item.LongestHoldDuration + item.ACW,
        Notes: item.ContactNotes === "" ? null : item.ContactNotes,
        Wrapup: item.WrapUpData !== null ? item.WrapUpData.split(",") : null,
        Tag: item.ContactTags !== null ? item.ContactTags.split(",") : null,
        orgId: item.OrganizationId,
        orgName: item.Name
    }));
    return contacts;
}

async function getRecordForManualOutbound(userid, source, startDateTime, endDateTime, orgId, agentId, fetchingOffSetAndLimit) {
    const conDB = await rds.createConnectionwithDB(userid, true, source);
    const sql = `SELECT
    cd.InitiationTimestamp,
    cd.AgentInteractionDuration,
    cd.LongestHoldDuration,
    cd.ContactId,
    cd.ACW,
    cd.ContactAddress,
    cd.DNIS,
    cd.UserId,
    cd.InitiationMethod,
    cd.OrganizationId,
    Org.Name,
    u.UserName,
        (SELECT
            CONCAT(GROUP_CONCAT(w.Name))
        FROM
            Wrapup_Codes w
                LEFT OUTER JOIN
            Contact_Wrapup c ON c.WrapupId = w.WrapupId
        WHERE
            c.ContactId = cd.ContactId
        GROUP BY c.ContactId) AS WrapUpData,
    (SELECT
            CONCAT(GROUP_CONCAT(t.Name))
        FROM
            Tag t
                LEFT OUTER JOIN
            Contact_Tag c ON c.TagId = t.TagId
        WHERE
            c.ContactId = cd.ContactId
        GROUP BY c.ContactId) AS ContactTags,
    (SELECT
            Description
        FROM
            Contact_Notes CN
        WHERE
            CN.ContactId = cd.ContactId
        ORDER BY IFNULL(UpdatedDate, CreatedDate) DESC
        LIMIT 1) ContactNotes
    FROM Organization Org 
    RIGHT JOIN Reporting_Call_Detail cd on Org.Id = cd.OrganizationId AND FIND_IN_SET(cd.OrganizationId, COALESCE(?,cd.OrganizationId))
    INNER JOIN Users u ON cd.UserId = u.UserId
    WHERE cd.InitiationMethod = 'OUTBOUND' AND cd.Channel = 'VOICE' AND cd.InitiationTimestamp BETWEEN ? AND ?
    AND FIND_IN_SET(cd.UserId, COALESCE(?,cd.UserId))
    limit ? offset ?`;

    console.log("Query : ", sql);

    const field = [orgId, startDateTime, endDateTime, agentId, Number(fetchingOffSetAndLimit.limit), Number(fetchingOffSetAndLimit.offSet)];
    const result = await rds.getRecordFromRDS(conDB, sql, field);
    console.log({ result });

    const count = `SELECT COUNT(*) as Count
    FROM Organization Org 
    RIGHT JOIN Reporting_Call_Detail cd on Org.Id = cd.OrganizationId AND FIND_IN_SET(cd.OrganizationId, COALESCE(?,cd.OrganizationId))
    INNER JOIN Users u ON cd.UserId = u.UserId
    WHERE cd.InitiationMethod = 'OUTBOUND' AND cd.Channel = 'VOICE' AND cd.InitiationTimestamp BETWEEN ? AND ?
    AND FIND_IN_SET(cd.UserId, COALESCE(?,cd.UserId))`
    const fieldForCount = [orgId, startDateTime, endDateTime, agentId];
    const resultOfCount = await rds.getRecordFromRDS(conDB, count, fieldForCount);
    console.log({ resultOfCount });


    await rds.endConnection(conDB);
    return { result, resultOfCount };
}

function payload(event) {
    const startDateTime = event?.queryStringParameters?.startDateTime ? event.queryStringParameters.startDateTime : null;
    const endDateTime = event?.queryStringParameters?.endDateTime ? event.queryStringParameters.endDateTime : null;
    const orgId = event.queryStringParameters.orgId ? event.queryStringParameters.orgId : null;
    const agentId = event.queryStringParameters.agentId ? event.queryStringParameters.agentId : null;

    return { startDateTime, endDateTime, orgId, agentId };
}

function setOffSetAndLimit(event) {
    let offSet;
    let limit;
    if (event.queryStringParameters && event.queryStringParameters.downloadBit == "true") {
        limit = 80000
        offSet = 0;
    }
    else {
        offSet = event?.queryStringParameters?.offset ? event.queryStringParameters.offset : 0;
        limit = event?.queryStringParameters?.limit ? event.queryStringParameters.limit : 50;
    }
    return { limit, offSet }

}
