const rds = require("rds")
let conDb;
exports.handler = async (event, context, callback) => {

    let response;
    try {
        const userId = event.headers.userid || event.headers.Userid;
        response = rds.response;
        const role = event.queryStringParameters ? event.queryStringParameters.role : null;
        const type = event.queryStringParameters?.type || null;
        const getData = await getRpFromDatabase(userId, role, type);
        if (getData.length === 0) {
            response.statusCode = 204;
            response.body = JSON.stringify(getData);
            callback(null, response);


        }
        else {

            response.statusCode = 200;
            response.body = JSON.stringify(getData);
            callback(null, response);
        }
    }
    catch (error) {
        console.log({ error });
        let connection = await checkConnection(conDb);
        if (connection) {
            console.log("ending connnection in catch");
            await rds.endConnection(conDb);
        }
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);
    }
};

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

/**
 * ai_generated_code: DashboardDesign.Type list for the NOT EXISTS clause — no per-type map to maintain.
 * - custom and default share one pool (both included so RPs follow either interchangeably).
 * - Any other value is a single-type pool (new product types work without code changes).
 * - Missing/empty type keeps prior API behavior: treat as the custom+default pool.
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

async function getRpFromDatabase(userId, role, type) {
    conDb = await rds.createConnectionwithDB(userId, true);
    let queryToGetRp;
    let whereClause = '';
    let fields = [role];
    const types = dashboardTypeClause(type);
    whereClause = ` AND dd.Type IN (${types.map(() => '?').join(', ')})`;
    fields.push(...types);
    if (role == 'admin') {
        queryToGetRp = `SELECT Name,RoutingProfileId FROM Routing_Profile WHERE isDeleted = 0`;
        console.log("admin")
    }
    else {
        queryToGetRp = `SELECT rp.Name,rp.RoutingProfileId 
                        FROM Routing_Profile as rp
                        WHERE rp.isDeleted = 0 AND NOT EXISTS(SELECT 1 
        				FROM DashboardRoutingProfile as drp
                        INNER JOIN DashboardDesign as dd ON drp.DashboardId = dd.Id AND dd.SecurityProfileId = ?
                        WHERE drp.RoutingProfileId = rp.RoutingProfileId ${whereClause});`;
    }
    const resultForRp = await rds.getRecordFromRDS(conDb, queryToGetRp, fields);
    await rds.endConnection(conDb);
    console.log({ resultForRp })
    return resultForRp;
}
