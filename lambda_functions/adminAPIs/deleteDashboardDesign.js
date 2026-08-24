const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    let conDB;
    let response = rds.response;
    try {
        // payload Validation
        const schema = Joi.object().keys({
            dashboardId: Joi.number().required(),
            createdBy: Joi.string().required(),
            name: Joi.string().optional(),
            eventType: Joi.string().optional(),
            module: Joi.string().optional(),
            subModule: Joi.string().optional(),
            reason: Joi.string().optional()
        }).unknown(false);


        const payload = event["pathParameters"];
        const requestBody = JSON.parse(event.body || '{}');
        const { eventType, module, subModule, reason, name } = requestBody;
        const values = schema.validate({ ...payload, eventType, module, subModule, reason, name });
        if (values.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
        }

        const userId = event.headers.userid || event.headers.Userid;
        conDB = await rds.createConnectionwithDB(userId, true);


        // check Dashboard exist or not
        let checkExist = await checkDashboardExist(payload, conDB)

        if (checkExist.length > 0) {
            let timezone = await rds.getTimezone(conDB)
            let timeNow = await rds.formatTimezone(timezone, new Date());


            await Promise.all([
                deleteWidgetData(payload, conDB),
                deleteRoutingProfileData(payload, conDB),
                deleteDashboardTabs(payload, conDB),
                deleteDashboardDesignData(payload, conDB),
            ]);

            // Send audit log to SQS instead of direct DB insertion
            await sendAuditEventToSQS(payload, timeNow, userId, { eventType, module, subModule, reason, name });

            await rds.endConnection(conDB);
            response.statusCode = 200;
            response.body = JSON.stringify({ message: "Data has been deleted successfully" });
            callback(null, response);

        }
        else {
            await rds.endConnection(conDB);
            response.statusCode = 409;
            response.body = JSON.stringify({ message: "No data found" });
            callback(null, response);

        }


    }
    catch (error) {
        console.log({ error });
        let connectionCheck = await checkConnection(conDB);
        if (connectionCheck) {
            console.log("ending connnection in catch");
            await rds.endConnection(conDB);
        }
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);
    }
};

async function deleteWidgetData(payload, conDB) {
    const queryToDeleteWidget = `Delete From DashboardWidget Where DashboardId = ?`;
    await rds.getRecordFromRDS(conDB, queryToDeleteWidget, [payload.dashboardId]);
}

async function deleteRoutingProfileData(payload, conDB) {

    const queryToDeleteRp = `Delete From DashboardRoutingProfile Where DashboardId = ?`;
    await rds.getRecordFromRDS(conDB, queryToDeleteRp, [payload.dashboardId]);

}


async function deleteDashboardDesignData(payload, conDB) {
    const queryToInsertData = `Delete From DashboardDesign Where Id = ?`;
    await rds.getRecordFromRDS(conDB, queryToInsertData, [payload.dashboardId]);
}

async function checkDashboardExist(payload, conDB) {
    const queryToCheckDashboard = `Select * from DashboardDesign Where Id = ?`;
    const result = await rds.getRecordFromRDS(conDB, queryToCheckDashboard, [payload.dashboardId]);
    console.log({ result });
    return result;
}

async function checkConnection(conDb) {

    try {
        let checkQuery = `Select 1`;
        await rds.getRecordFromRDS(conDb, checkQuery, [])
        return true;
    }
    catch (e) {
        console.log("error in check connection function", e);
        return false;
    }

}


async function sendAuditEventToSQS(payload, timeNow, userId, auditFields) {
    if (auditFields.eventType && auditFields.module) {
        const auditMessage = {
            UserId: userId,
            DateCreated: timeNow,
            Name: auditFields.name,
            CreatedBy: payload.createdBy,
            EventType: auditFields.eventType,
            Module: auditFields.module,
            SubModule: auditFields.subModule,
            Reason: auditFields.reason
        };
        
        const messageId = `${auditFields.module}_${auditFields.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const params = {
            MessageBody: JSON.stringify(auditMessage),
            QueueUrl: process.env.queueUrl,
            MessageGroupId: `${auditFields.module}_${auditFields.subModule}`,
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


async function deleteDashboardTabs(payload, conDB) {
    const queryToDeleteDashboardTab = `Delete From DashboardTab Where DashboardId = ?`;
    await rds.getRecordFromRDS(conDB, queryToDeleteDashboardTab, [payload.dashboardId]);
}