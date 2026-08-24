const rds = require("rds");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
exports.handler = async (event, context, callback) => {

    try {
        console.log("EVENT: ", event)
        let resp = rds.response;
        resp.statusCode = 200;
        const UserId = event.headers.userid || event.headers.Userid;
        let body = JSON.parse(event.body);
        console.log("BODY: ", body);

        if (!UserId) {
            console.log("user not found ", UserId);
            resp.statusCode = 404;
            resp.body = JSON.stringify({ message: "User not found" });
        }
        else {
            resp = await updateDashboardData(resp, UserId, body);
        }

        return resp;
    }
    catch (err) {
        let resp = rds.response;
        resp.statusCode = 500;
        return resp;
    }
};

async function updateDashboardData(resp, UserId, body) {
    console.log({ body })
    const { tabName, link, isEnabled, id, isQuickLink, openingType, tabColor, textColor } = body;
    const conDB = await rds.createConnectionwithDB(UserId, true);

    try {
        if (link.length >= 2048) {
            return { ...resp, body: JSON.stringify({ status: resp.statusCode, code: 406, message: "Link characters limit exceeded" }) };
        }

        const query = "UPDATE DashboardTab SET TabName=?, Link=?, isEnabled=?,isQuickLink=?, openingType=?, tabColor=?, textColor=? WHERE Id=?";
        const field = [tabName, link, isEnabled, isQuickLink, openingType, tabColor, textColor, id];
        const result = await rds.getRecordFromRDS(conDB, query, field);

        console.log({ result });
        await rds.endConnection(conDB);

        if (result && result.affectedRows !== 0) {
            await sendAuditEventToSQS(body, UserId);
            return { ...resp, body: JSON.stringify({ status: resp.statusCode, code: 200, message: "Data updated successfully", response: resp }) };
        }

        if (result && result.affectedRows === 0) {
            return { ...resp, body: JSON.stringify({ result, status: resp.statusCode, code: 406, message: "No row affected" }) };
        }
    }
    catch (error) {
        await rds.endConnection(conDB);
        console.log({ error });

        resp = { ...resp, statusCode: error.statusCode || 500, body: JSON.stringify({ status: resp.statusCode, code: 500, message: "Error Occurred" }) };
    }

    return resp;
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
