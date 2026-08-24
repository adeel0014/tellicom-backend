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
            dashboardName: Joi.string().required(),
            dashboardId: Joi.number().required(),
            role: Joi.string().required(),
            description: Joi.string().allow(null,''), 
            updatedBy: Joi.string().required(),
            type: Joi.string().required(),
            isEnabled: Joi.boolean(),
            templateName: Joi.string().required(),
            routingProfileIds: Joi.array().items(Joi.string()).required(),
            widgets: Joi.array().items(Joi.object({
                name: Joi.string().required(),
                position: Joi.number().required()
            })),
            eventType: Joi.string().optional(),
            module: Joi.string().optional(),
            subModule: Joi.string().optional(),
            reason: Joi.string().optional()
        }).unknown(false);

        const data = JSON.parse(event.body);
        const values = schema.validate({ ...data });
        if (values.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
        }

        const userId = event.headers.userid || event.headers.Userid;
        conDB = await rds.createConnectionwithDB(userId, true);

        // fetching dashboard name to check its already exist or not
        const checkIfExist = await checkDashboardNameExist(conDB, data);
        console.log({ checkIfExist })
        if (checkIfExist.length > 0) {
            await rds.endConnection(conDB);
            response.statusCode = 409;
            response.body = JSON.stringify({ message: "Dashboard already exist with same name" });
            callback(null, response);

        }
        else {
                await updatingDashboardDesignData(conDB, data, userId)
                await rds.endConnection(conDB);
                response.statusCode = 200;
                response.body = JSON.stringify({ message: "Data has been updated successfully" });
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

async function updateWidgetData(data, conDB) {

    const queryToDeleteWidget = `Delete from DashboardWidget where dashboardId = ? `;
    const result = await rds.getRecordFromRDS(conDB, queryToDeleteWidget, [data.dashboardId]);
    console.log({ result });

    const widgetData = data.widgets.map((widget) => [
        widget.name,
        widget.position,
        data.dashboardId,
    ]);
    if (widgetData.length > 0) {
        const queryToInsertRp = `Insert into DashboardWidget (Name,Position,DashboardId) Values ?`;
        await rds.getRecordFromRDS(conDB, queryToInsertRp, [widgetData]);
    } else {
        console.log("No widgets to insert. Skipping insert query.");
    }
}

async function updateRoutingProfileIds(data, conDB) {

    const queryToDeleteRp = `Delete from DashboardRoutingProfile where dashboardId = ? `;
    const resultOfDelete = await rds.getRecordFromRDS(conDB, queryToDeleteRp, [data.dashboardId]);
    console.log({ resultOfDelete });

    const routingProfileIds = data.routingProfileIds.map((routingProfile) => [
        data.dashboardId,
        routingProfile,
    ]);
    const queryToInsertRp = `Insert into DashboardRoutingProfile (DashboardId,RoutingProfileId) Values ?`;
    await rds.getRecordFromRDS(conDB, queryToInsertRp, [routingProfileIds]);

}

async function updateDashboardDesignData(data, timeNow, conDB) {
    const queryToInsertData = `Update DashboardDesign Set Name = ?, Description = ?, Type = ?, TemplateId = ?, UpdatedOn = ?, 
                                UpdatedBy =?, SecurityProfileId = ? Where Id = ?`;
    const fields = [data.dashboardName, data.description, data.type, data.templateName, timeNow, data.updatedBy, data.role, data.dashboardId];
    const resultOfQuery = await rds.getRecordFromRDS(conDB, queryToInsertData, fields);
    console.log({ resultOfQuery });
    return resultOfQuery;
}

async function checkDashboardNameExist(conDB, data) {
    const queryToCheckDashboardName = `Select Id,Name from DashboardDesign Where Name = ? AND SecurityProfileId = ? and Id <> ?`;
    const result = await rds.getRecordFromRDS(conDB, queryToCheckDashboardName, [data.dashboardName,data.role,data.dashboardId]);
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

async function sendAuditEventToSQS(data, timeNow, userId) {
    if (data.eventType && data.module) {
        const auditMessage = {
            UserId: userId,
            DateCreated: timeNow,
            Name: data.dashboardName,
            CreatedBy: data.updatedBy,
            EventType: data.eventType,
            Module: data.module,
            SubModule: data.subModule,
            Reason: data.reason
        };
        
        const messageId = `${data.module}_${data.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const params = {
            MessageBody: JSON.stringify(auditMessage),
            QueueUrl: process.env.queueUrl,
            MessageGroupId: `${data.module}_${data.subModule}`,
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

async function updatingDashboardDesignData(conDB, data, userId) {

    let timezone = await rds.getTimezone(conDB)
    let timeNow = await rds.formatTimezone(timezone, new Date());

    // update Dashboard Design Data into DashboardDesign table
    await updateDashboardDesignData(data, timeNow, conDB);

    // update Routing profile data into DashboardRoutingProfile table
    await updateRoutingProfileIds(data, conDB);

    // update Dashboard Design Data into DashboardWidget table
    await updateWidgetData(data, conDB);

    // Send audit log to SQS instead of direct DB insertion
    await sendAuditEventToSQS(data, timeNow, userId);
}