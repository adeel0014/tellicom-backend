const rds = require('rds');

const isValidDate = (val) => val && !isNaN(Date.parse(val));
const normalize = (val) => {
    if (!val || val === 'ALL') return null;
    if (Array.isArray(val)) {
        if (val.length === 0 || val.includes('ALL')) return null;
        return val.join(',');
    }
    return val;
};


const mapAuditRecord = (record) => ({
    ...record,
    Action: record.EventType,
    SubModule: record.SubModule || 'No Sub-module',
});

exports.handler = async (event, context, callback) => {
    const UserId = event.headers.userid || event.headers.Userid;
    const limit  = parseInt(event.queryStringParameters?.limit)  || 500;
    const offset = parseInt(event.queryStringParameters?.offset) || 0;

    let body = {};
    if (event.body) {
        body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    }
    // ai_generated_code: audit filter users only via body `users` array
    const { startDate, endDate, module, subModule, users, eventType } = body;

    if (startDate && !isValidDate(startDate)) {
        return callback(null, { ...rds.response, statusCode: 400, body: JSON.stringify({ message: 'Invalid startDate format' }) });
    }
    if (endDate && !isValidDate(endDate)) {
        return callback(null, { ...rds.response, statusCode: 400, body: JSON.stringify({ message: 'Invalid endDate format' }) });
    }
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
        return callback(null, { ...rds.response, statusCode: 400, body: JSON.stringify({ message: 'startDate must be before endDate' }) });
    }

    const filters = {
        module:    normalize(module),
        subModule: normalize(subModule),
        userId:    normalize(users),
        eventType: normalize(eventType),
        startDate: startDate ?? null,
        endDate:   endDate ?? null
    };

    let response = rds.response;
    let conDB = await rds.createConnectionwithDB(UserId, true);

    try {
        let callStoredProcedure = `CALL AuditLogs(?,?,?,?,?,?,?,?)`;
        let field = [
            limit,
            offset,
            filters.module,
            filters.subModule,
            filters.userId,
            filters.eventType,
            filters.startDate,
            filters.endDate
        ];
        let resultOfStoredProcedure = await rds.getRecordFromRDS(conDB, callStoredProcedure, field);

        if (resultOfStoredProcedure.length > 0) {
            const totalCount = resultOfStoredProcedure[0][0].RowCount;
            const mappedData = (resultOfStoredProcedure[1] || []).map(mapAuditRecord);
            let responsse_data = {
                count: totalCount,
                limit,
                offset,
                totalPages: Math.ceil(totalCount / limit),
                currentPage: Math.floor(offset / limit) + 1,
                data: mappedData
            };

            response.statusCode = 200;
            response.body = JSON.stringify(responsse_data);
        }
        else {
            response.statusCode = 404;
            response.body = JSON.stringify({ message: "Data is not retrieved" });
        }
    }
    catch (error) {
        console.log("Error in getting audit logs", { error, userId: event.headers?.userid || null });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }
};
 