const rds = require("rds");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

exports.handler = async (event, context, callback) => {
    console.log("EVENT: ", event);
    let response = rds.response;
    try {
        const body = JSON.parse(event.body);
        const id = body["id"];
        const userId = event.headers.userid || event.headers.Userid;
        if (!userId) {
            console.log("user not found ", userId);
            response.statusCode = 404;
            response.body = JSON.stringify({ message: "User not found" });
            return callback(null, response);
        }
        if (!id) {
            response.statusCode = 400;
            response.body = JSON.stringify({ message: "Dashboard Tab cannot be deleted" });
            return callback(null, response);
        }
        const conDB = await rds.createConnectionwithDB(userId, true);
        const resultIfExist = await checkIdIfExist(conDB, id);
        if (resultIfExist == null || resultIfExist.length == 0) {
            await rds.endConnection(conDB);
            response.statusCode = 409;
            response.body = JSON.stringify({ message: "No data found" });
            callback(null, response);
        }
        else {
            await deleteDashboardData(conDB, id)
            await rds.endConnection(conDB);
            await sendAuditEventToSQS(body, userId);
            response.statusCode = 200;
            response.body = JSON.stringify({ message: "Data has been deleted successfully" });
            callback(null, response);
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

async function checkIdIfExist(conDB, id) {
    const queryToCheck = `Select * From DashboardTab Where Id = ?`;
    const resultIfExist = await rds.getRecordFromRDS(conDB, queryToCheck, [id]);
    return resultIfExist;
}

async function deleteDashboardData(conDB, id) {

    const deleteQuery = `DELETE FROM DashboardTab Where Id = ?`
    const result = await rds.getRecordFromRDS(conDB, deleteQuery, [id]);
    console.log({ result });
    return result;
}

// ai_generated_code: same audit pattern as updateDashboardData.js (FIFO SQS for downstream DB audit)
async function sendAuditEventToSQS(body, UserId) {
    if (body.EventType && body.Module) {
        const auditMessage = {
            UserId: UserId,
            DateCreated: new Date().toISOString(),
            Name: body.tabName || 'Dashboard Tab',
            CreatedBy: body.createdBy || 'system',
            EventType: body.EventType,
            Module: body.Module,
            SubModule: body.SubModule,
            Reason: body.Reason || "Deleted Dashboard Tab"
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