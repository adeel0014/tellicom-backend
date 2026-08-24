const rds = require("rds");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
exports.handler = async (event, context, callback) => {
    console.log("Event: ", event);
    let resp = rds.response;
    try {
        const UserId = event.headers.userid || event.headers.Userid;
        const body = JSON.parse(event.body);
        resp.statusCode = 200;


        if (!UserId) {
            console.log("user not found ", UserId);
            resp.body = JSON.stringify({ status: resp.statusCode, code: 404, message: "User not found" });
        }
        else {
            resp = await saveData(body, resp, UserId)
        }

        callback(null, resp);
    } catch (error) {
        console.log("Error while saving Dashboard Data: ", error);
        resp.statusCode = error.statusCode || 500;
        resp.body = JSON.stringify({ 
            status:  error.statusCode || resp.statusCode, 
            code: error.statusCode || 500, 
            message: error.message || "Internal server error" });
        callback(null, resp);
    }
};

const validateInput = (tabName, link, toggle) => {
    if (!tabName && !link && !toggle) {
        return { valid: false, code: 204, message: "No content" };
    }
    if (link.length >= 2048) {
        return { valid: false, code: 429, message: "link characters limit exceeded" };
    }
    return { valid: true };
};

const checkTabLimit = async (conDB, dashboardId) => {
    const checkResult = await fetchCountOfDashboardTabs(conDB, dashboardId);
    if (checkResult[0].count > 9) {
        return { exceeded: true, code: 400, message: "Dashboard tabs limit exceeded" };
    }
    return { exceeded: false };
};

const checkDuplicate = async (conDB, tabName, dashboardId) => {
    const resultIfExist = await checkDuplicateData(tabName, dashboardId, conDB);
    if (resultIfExist.length > 0) {
        return { duplicate: true, code: 409, message: "Duplicate Entry" };
    }
    return { duplicate: false };
};

const insertDashboardTab = async (conDB, tabName, insertDBTabData) => {
    const result = await insertionOfDashboardTabsData(conDB, tabName, insertDBTabData);
    return { id: result.insertId, code: 200, message: "Data successfully added" };
};

async function saveData(body, resp, UserId) {
    const tabName = body["tabName"];
    const link = body["link"];
    const isQuickLink = body["isQuickLink"];
    const openingType = body['openingType'];
    const tabColor = body['tabColor'];
    const textColor = body['textColor'];
    const toggle = body["isEnabled"];
    const dashboardId = body["dashboardId"];

    const validation = validateInput(tabName, link, toggle);
    if (!validation.valid) {
        resp.body = JSON.stringify({ status: resp.statusCode, code: validation.code, message: validation.message });
        return resp;
    }
    let conDB
    try {
        conDB = await rds.createConnectionwithDB(UserId, true);
        
        const limitCheck = await checkTabLimit(conDB, dashboardId);
        if (limitCheck.exceeded) {
            resp.statusCode = 403;
            resp.body = JSON.stringify({ status: resp.statusCode, code: limitCheck.code, message: limitCheck.message });
            await rds.endConnection(conDB);
            return resp;
        }

        const duplicateCheck = await checkDuplicate(conDB, tabName, dashboardId);
        if (duplicateCheck.duplicate) {
            resp.statusCode = 409;
            resp.body = JSON.stringify({ status: resp.statusCode, code: duplicateCheck.code, message: duplicateCheck.message });
            await rds.endConnection(conDB);
            return resp;
        }

        const insertDBTabData = {link, toggle, dashboardId, isQuickLink, openingType, tabColor, textColor};
        const result = await insertDashboardTab(conDB, tabName, insertDBTabData);
        await rds.endConnection(conDB);
        resp.body = JSON.stringify({ status: resp.statusCode, id: result.id, code: result.code, message: result.message });
        await sendAuditEventToSQS(body, UserId);
    } catch (error) {
        console.log({ error });
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify({ status: resp.statusCode, code: 500, message: "Error occured" });
    }
    return resp;
}

async function fetchCountOfDashboardTabs(conDB, dashboardId) {
    const getCount = `SELECT COUNT(Id) as count FROM DashboardTab WHERE DashboardId = ?`;
    const checkResult = await rds.getRecordFromRDS(conDB, getCount, [dashboardId]);
    console.log("count: ", checkResult[0].count);
    return checkResult;
}

async function checkDuplicateData(tabName, dashboardId, conDB) {
    const checkDuplicate = `SELECT * FROM DashboardTab WHERE TabName = ? AND DashboardId = ?`;
    const fieldForDuplicate = [tabName, dashboardId];
    const resultIfExist = await rds.getRecordFromRDS(conDB, checkDuplicate, fieldForDuplicate);
    console.log({ resultIfExist });
    return resultIfExist;
}

async function insertionOfDashboardTabsData(conDB,tabName, insertDBTabData) {
    const {link, toggle, dashboardId, isQuickLink, openingType, tabColor, textColor} = insertDBTabData;
    const query = `INSERT into DashboardTab(TabName, Link, isEnabled,DashboardId,isQuickLink , openingType , tabColor, textColor) 
                VALUES(?,?,?,?,?,?,?,?)`;
    const insertData = [tabName, link, toggle, dashboardId, isQuickLink, openingType, tabColor, textColor];
    const result = await rds.getRecordFromRDS(conDB, query, insertData);
    return result;
}

async function sendAuditEventToSQS(body, UserId) {
    if (body.EventType && body.Module) {
        const auditMessage = {
            UserId: UserId,
            DateCreated: new Date().toISOString(),
            Name: body.tabName || 'Dashboard Tab',
            CreatedBy: body.username || 'system',
            EventType: body.EventType,
            Module: body.Module,
            SubModule: body.SubModule,
            Reason: body.Reason
        };
        
        const messageId = `${body.Module}_${body.SubModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const params = {
            MessageBody: JSON.stringify(auditMessage),
            QueueUrl: process.env.queueUrl,
            MessageGroupId: `${body.Module}_${body.SubModule}`,
            MessageDeduplicationId: messageId
        };
        
        try {
            const command = new SendMessageCommand(params);
            await sqs.send(command);
            console.log("Audit log sent to SQS");
        } catch (sqsError) {
            console.error("SQS send error:", sqsError);
            // Don't fail the main operation if audit logging fails
        }
    }
}
