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
            role: Joi.string().required(),
            description: Joi.string().allow(null, ''),
            createdBy: Joi.string().required(),
            type: Joi.string().required(),
            isEnabled: Joi.boolean(),
            templateName: Joi.string().required(),
            routingProfileIds: Joi.array().items(Joi.string()).required(),
            widgets: Joi.array().items(Joi.object({
                name: Joi.string().required(),
                position: Joi.number().required()
            })),
            EventType: Joi.string().optional(),
            Module: Joi.string().optional(),
            SubModule: Joi.string().optional(),
            Reason: Joi.string().optional()
        }).unknown(false);

        const data = JSON.parse(event.body);
        const values = schema.validate({ ...data });
        if (values.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
        }

        const userId = event.headers.userid || event.headers.Userid;
        conDB = await rds.createConnectionwithDB(userId, true);

        // fetching dashboard name to check its already exist or not
        const checkNameExist = await checkDashboardNameExist(conDB, data);

        if (checkNameExist.length > 0) {
            await rds.endConnection(conDB);
            response.statusCode = 409;
            response.body = JSON.stringify({ message: "Dashboard already exist with same name" });
            callback(null, response);

        }
        else {
            const checkRpExist = await checkRoutingProfileIds(data, conDB);
            if (checkRpExist.length > 0) {
                const getRole = await checkRole(data, conDB, checkRpExist);
                console.log({ getRole });
                if (getRole) {
                    await rds.endConnection(conDB);
                    response.statusCode = 409;
                    response.body = JSON.stringify({ message: "Routing profiles with the same security profile already associated with dashboard" });
                    callback(null, response);
                }
                else {
                    const dataInserted = await insertionInDatabase(conDB, data, userId);
                    await rds.endConnection(conDB);
                    response.statusCode = 200;
                    response.body = JSON.stringify({ id: dataInserted.insertId, message: "Data has been added successfully" });
                    callback(null, response);

                }

            }
            else {
                const dataInserted = await insertionInDatabase(conDB, data, userId);
                await rds.endConnection(conDB);
                response.statusCode = 200;
                response.body = JSON.stringify({ id: dataInserted.insertId, message: "Data has been added successfully" });
                callback(null, response);
            }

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

async function insertionOfWidgetData(data, insertionOfDashboardDesignData, conDB) {
    const widgetData = data.widgets.map((widget) => [
        widget.name,
        widget.position,
        insertionOfDashboardDesignData.insertId,
    ]);
    const queryToInsertRp = `Insert into DashboardWidget (Name,Position,DashboardId) Values ?`;
    await rds.getRecordFromRDS(conDB, queryToInsertRp, [widgetData]);
}

async function insertionOfRoutingProfileIds(data, insertionOfDashboardDesignData, conDB) {

    const routingProfileIds = data.routingProfileIds.map((routingProfile) => [
        insertionOfDashboardDesignData.insertId,
        routingProfile,
    ]);
    const queryToInsertRp = `Insert into DashboardRoutingProfile (DashboardId,RoutingProfileId) Values ?`;
    await rds.getRecordFromRDS(conDB, queryToInsertRp, [routingProfileIds]);

}

async function insertDashboardDesignDataIntoDb(data, timeNow, conDB) {
    const queryToInsertData = `Insert into DashboardDesign (Name,Description,Type,TemplateId,CreatedOn,CreatedBy,SecurityProfileId)
                                    Values (?,?,?,?,?,?,?)`;
    const fields = [data.dashboardName, data.description, data.type, data.templateName, timeNow, data.createdBy, data.role];
    const resultOfQuery = await rds.getRecordFromRDS(conDB, queryToInsertData, fields);
    return resultOfQuery;
}

async function checkDashboardNameExist(conDB, data) {
    const queryToCheckDashboardName = `Select * from DashboardDesign Where Name = ? AND SecurityProfileId = ?`;
    const result = await rds.getRecordFromRDS(conDB, queryToCheckDashboardName, [data.dashboardName, data.role]);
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
    if (data.EventType && data.Module) {
        const auditMessage = {
            UserId: userId,
            DateCreated: timeNow,
            Name: data.dashboardName,
            CreatedBy: data.createdBy,
            EventType: data.EventType,
            Module: data.Module,
            SubModule: data.SubModule,
            Reason: data.Reason
        };
        
        const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const params = {
            MessageBody: JSON.stringify(auditMessage),
            QueueUrl: process.env.queueUrl,
            MessageGroupId: `${data.Module}_${data.SubModule}`,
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

/**
 * ai_generated_code: Builds the IN clause for DashboardDesign.Type based on the input type.
 * - custom and default → both types in the clause (interchangeable).
 * - All other types → that type only (future types need no API update).
 */
function dashboardTypeClause(dashboardType) {
    if (dashboardType === null || dashboardType === undefined || dashboardType === '') {
        return ['custom', 'default'];
    }
    if (dashboardType === 'custom' || dashboardType === 'default') {
        return ['custom', 'default'];
    }
    return [dashboardType];
}

async function checkRoutingProfileIds(data, conDB) {
    const types = dashboardTypeClause(data.type);
    const whereClause = ` AND dd.Type IN (${types.map(() => '?').join(', ')})`;
    const queryToCheckRp = `SELECT dd.Id AS DashboardId, drp.RoutingProfileId FROM DashboardDesign dd 
    INNER JOIN DashboardRoutingProfile drp on drp.DashboardId = dd.Id 
    WHERE drp.RoutingProfileId = ? ${whereClause};`;
    const promises = data.routingProfileIds.map((rP) =>
        rds.getRecordFromRDS(conDB, queryToCheckRp, [rP, ...types])
    );
    const checkRpArray = await Promise.all(promises);
    const flattenedArray = checkRpArray.flat();
    console.log("flattenedArray: ", flattenedArray);
    return flattenedArray;
}

async function checkRole(data, conDB, checkRpExist) {

    const queryToCheckRole = `SELECT * FROM DashboardDesign WHERE Id IN (?) AND SecurityProfileId = ?`;
    const dashboardIds = checkRpExist.map(rp => rp.DashboardId);
    console.log({ dashboardIds });
    const records = await rds.getRecordFromRDS(conDB, queryToCheckRole, [dashboardIds, data.role]);
    console.log("records: ", records);
    return records.length > 0;

}

async function insertionInDatabase(conDB, data, userId) {

    let timezone = await rds.getTimezone(conDB)
    let timeNow = await rds.formatTimezone(timezone, new Date());

    // insertion of Dashboard Design Data into DashboardDesign table
    const insertionOfDashboardDesignData = await insertDashboardDesignDataIntoDb(data, timeNow, conDB);

    // insertion of Routing profile data into DashboardRoutingProfile table
    await insertionOfRoutingProfileIds(data, insertionOfDashboardDesignData, conDB);

    // insertion of Dashboard Design Data into DashboardWidget table
    await insertionOfWidgetData(data, insertionOfDashboardDesignData, conDB);

    // Send audit log to SQS instead of direct DB insertion
    await sendAuditEventToSQS(data, timeNow, userId);
    
    console.log("insert id: ", insertionOfDashboardDesignData)
    return insertionOfDashboardDesignData;
}