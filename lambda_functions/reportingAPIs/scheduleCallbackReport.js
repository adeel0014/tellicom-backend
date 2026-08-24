const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

function parseRequestParams(event) {
    const UserId = event.headers.userid || event.headers.Userid;
    const source = event.headers.source;
    const aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key').toString(CryptoJS.enc.Utf8);

    let queues = event["queues"];
    queues = queues == [] || queues == '' ? null : queues.toString();

    return {
        aesDecrypt,
        source,
        startDate: event["startDate"] || null,
        endDate: event["endDate"] || null,
        queues
    };
}

function getCallbackDetailsQuery() {
    return `SELECT rcd.InitiationTimestamp, cd.FirstName, rcd.ContactAddress, rcd.ConnectedToAgentTimestamp, rcd.DisconnectReason, TIMESTAMPDIFF(SECOND, rcd.InitiationTimestamp, rcd.ConnectedToAgentTimestamp) as difference
	FROM Reporting_Call_Detail as rcd LEFT OUTER JOIN Customer_Detail as cd on rcd.ContactAddress = cd.PrimaryPhone
	where InitiationMethod = "CALLBACK"
	AND FIND_IN_SET(QueueName, IFNULL(?,QueueName))
	AND date(InitiationTimestamp) BETWEEN ? AND ?
	ORDER BY InitiationTimestamp ASC`;
}

function getFailedCountQuery() {
    return `SELECT COUNT(ContactId) as failed
		FROM Reporting_Call_Detail
		WHERE InitiationMethod = "CALLBACK"
		AND 
		(DisconnectReason != "CUSTOMER_DISCONNECT"
		AND DisconnectReason != "AGENT_DISCONNECT" )
		AND ACW = 0
		AND FIND_IN_SET(QueueName, IFNULL(?,QueueName))
		AND date(InitiationTimestamp) BETWEEN ? AND ? 
		ORDER BY InitiationTimestamp DESC`;
}

function getCompletedCountQuery() {
    return `SELECT COUNT(ContactId) as completed
		FROM Reporting_Call_Detail
		WHERE InitiationMethod = "CALLBACK"
		AND ACW > 0
		AND FIND_IN_SET(QueueName, IFNULL(?,QueueName))
		AND date(InitiationTimestamp) BETWEEN ? AND ?
		ORDER BY InitiationTimestamp DESC`;
}

function getAbandonedCountQuery() {
    return `SELECT COUNT(ContactId) as abandoned
		FROM Reporting_Call_Detail
WHERE InitiationMethod = "CALLBACK"
AND ConnectedToAgentTimestamp is null
AND DisconnectReason = "CUSTOMER_DISCONNECT"
		AND FIND_IN_SET(QueueName, IFNULL(?,QueueName))
		AND date(InitiationTimestamp) BETWEEN ? AND ?
		ORDER BY InitiationTimestamp DESC`;
}

function buildQueryFields(queues, startDate, endDate) {
    return [queues, startDate, endDate];
}

function transformCallbackDetails(result) {
    return result.map(item => ({
        StartTime: item.InitiationTimestamp,
        CallerName: item.FirstName,
        Phone: item.ContactAddress,
        DelayedMinute: item.ConnectedToAgentTimestamp ? item.difference : null,
        Disposition: item.DisconnectReason
    }));
}

async function executeQuery(conDB, sql, field) {
    const result = await rds.getRecordFromRDS(conDB, sql, field);
    console.log("result length " + result.length);
    console.log({ result });
    return result;
}

async function fetchCallbackDetails(conDB, params) {
    const sql = getCallbackDetailsQuery();
    const field = buildQueryFields(params.queues, params.startDate, params.endDate);
    const result = await executeQuery(conDB, sql, field);

    if (result.length === 0) {
        return { status: "404", body: "no data available" };
    }

    return {
        status: "200",
        body: transformCallbackDetails(result)
    };
}

async function fetchMetricCount(conDB, params, queryFn, fieldName) {
    const sql = queryFn();
    const field = buildQueryFields(params.queues, params.startDate, params.endDate);
    const result = await executeQuery(conDB, sql, field);

    if (result.length === 0) {
        throw new Error(`error fetching ${fieldName}`);
    }

    return result[0][fieldName];
}

async function fetchAllMetrics(conDB, params) {
    const obj = await fetchCallbackDetails(conDB, params);

    if (obj.status === "404") return obj;

    obj.Failed = await fetchMetricCount(conDB, params, getFailedCountQuery, 'failed');
    obj.Completed = await fetchMetricCount(conDB, params, getCompletedCountQuery, 'completed');
    obj.Abandoned = await fetchMetricCount(conDB, params, getAbandonedCountQuery, 'abandoned');

    return obj;
}

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);

    const params = parseRequestParams(event);
    console.log("source: ", params.source);
    let conDB;
    try {
        conDB = await rds.createConnectionwithDB(params.aesDecrypt, false, params.source);

        const obj = await fetchAllMetrics(conDB, params);
        await rds.endConnection(conDB);
        callback(null, obj);
    } catch (err) {
        console.error("Error: ", err);
        if (conDB) await rds.endConnection(conDB);
        callback(null, {
            status: err.statusCode || 501,
            message: JSON.stringify(err.message),
            body: null
        });
    }
};