const rds = require("rds");

function isObjectEmpty(obj) {
    for (let key in obj) {
        if (obj.hasOwnProperty(key)) {
            return false;
        }
    }
    return true;
}

function parseEventBody(event) {
    const UserId = event.headers.userid || event.headers.Userid;
    const parsedBody = JSON.parse(event.body);
    return { UserId, parsedBody };
}

function extractRequestParams(parsedBody) {
    return {
        ThreadId: parsedBody["ThreadId"],
        AgentName: parsedBody["agentName"],
        status: parsedBody["status"],
        transfer: parsedBody['transfer'],
        contactId: parsedBody['ContactId']
    };
}

async function handleInProgressStatus(conDB, params) {
    console.log("InProgress");
    const sql = 'UPDATE Email_Activity SET Status=?, ContactId=?, AgentName=? WHERE ThreadId=? AND InitiationMethod = ? AND Status=?';
    const field = [params.status, params.contactId, params.AgentName, params.ThreadId, "INBOUND", "Routed"];
    return await rds.getRecordFromRDS(conDB, sql, field);
}

async function handleTransferStatus(conDB, params) {
    console.log("transfer");
    const sql = 'UPDATE Email_Activity SET Status=?, AgentName=? WHERE ThreadId=? AND (Status=? OR Status=?)';
    const field = [params.status, params.AgentName, params.ThreadId, "Routed", "InProgress"];
    await rds.getRecordFromRDS(conDB, sql, field);
    console.log("Status updated in case of transfer");
    
    const timezone = await rds.getTimezone(conDB);
    const timeNow = await rds.formatTimezone(timezone, new Date());
    const sql1 = `SELECT Type,TEXT,MessageText,MessageId,HaveAttachments,Channel,InitiationMethod,AttachmentsUrl,Status,InlineAttachmentKeys,Attributes,OutlookMessageID FROM Email_Activity where ThreadId = ? order by ActivityId DESC limit 1`;
    const result1 = await rds.getRecordFromRDS(conDB, sql1, [params.ThreadId]);
    console.log("transfer record: ", result1);
    
    const insertSql = `INSERT INTO Email_Activity (ThreadId,ActivityTime,Type,TEXT,MessageText,MessageId,HaveAttachments,Channel,InitiationMethod,AttachmentsUrl,Status,InlineAttachmentKeys,Attributes,OutlookMessageID,ContactId) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    const insertField = [params.ThreadId, timeNow, result1[0].Type, result1[0].TEXT, result1[0].MessageText, result1[0].MessageId, result1[0].HaveAttachments, 'Email', 'TRANSFER', result1[0].AttachmentsUrl, 'Routed', result1[0].InlineAttachmentKeys, result1[0].Attributes, result1[0].OutlookMessageID, params.contactId];
    return await rds.getRecordFromRDS(conDB, insertSql, insertField);
}

async function handleCompleteStatus(conDB, params) {
    console.log("complete");
    const sql = 'UPDATE Email_Activity SET Status=?, AgentName=? WHERE ThreadId=? AND (Status=? OR Status=?)';
    const field = [params.status, params.AgentName, params.ThreadId, "Routed", "InProgress"];
    
    if (params.ThreadId && !params.transfer) {
        const queryThread = "UPDATE Email_Thread set isActive=0 where ThreadId=" + params.ThreadId;
        await rds.getRecordFromRDS(conDB, queryThread, []);
    }
    
    return await rds.getRecordFromRDS(conDB, sql, field);
}

async function processStatusUpdate(conDB, params) {
    if (params.status == "InProgress") {
        return await handleInProgressStatus(conDB, params);
    }
    if (params.status == "complete" && params.transfer) {
        return await handleTransferStatus(conDB, params);
    }
    return await handleCompleteStatus(conDB, params);
}

function buildSuccessResponse(response, result) {
    if (result) {
        response.statusCode = 200;
        response.body = JSON.stringify({ message: "Data updated successfully" });
    } else {
        response.statusCode = 404;
        response.body = JSON.stringify({ message: "Data not found" });
    }
}

async function processRequest(UserId, parsedBody, response, callback) {
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const params = extractRequestParams(parsedBody);

    try {
        const result = await processStatusUpdate(conDB, params);
        buildSuccessResponse(response, result);
        await rds.endConnection(conDB);
        console.log({ response });
        callback(null, response);
    } catch (error) {
        console.log("Error while processing request:", error, UserId, params);
        if(conDB) {
            await rds.endConnection(conDB);
        }
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
}

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log(event);
    
    const { UserId, parsedBody } = parseEventBody(event);
    const check = isObjectEmpty(parsedBody);
    const response = rds.response;
    
    if (!check) {
        await processRequest(UserId, parsedBody, response, callback);
    } else {
        response.statusCode = 200;
        response.body = JSON.stringify({ message: "Updated" });
        callback(null, response);
    }
};