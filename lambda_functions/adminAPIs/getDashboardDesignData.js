const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    let conDB;
    let finalResponse = null; 
    let response = rds.response;
    try {
        // payload Validation
        const schema = Joi.object().keys({
            dashboardId: Joi.number().required(),
        }).unknown(false);
        console.log('pathStringParameters: ', event.pathParameters);
        const dashboardId = event.pathParameters.dashboardId;
        const values = schema.validate({ dashboardId });
        if (values.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
        }

        const userId = event.headers.userid || event.headers.Userid;
        conDB = await rds.createConnectionwithDB(userId, true);

        // Fetching Dashboard Data against the Dashboard Id
        const getDataFromDb = await fetchingDashboardData(conDB, dashboardId);

        if (getDataFromDb.length > 0) {

            // Fetching Routing Profiles against the Dashboard Id
            const getRp = await fetchingRoutingProfile(conDB, dashboardId);

            // Fetching Widgets against the Dashboard Id
            const getWidgets = await fetchingWidgets(conDB, dashboardId);

            // Fetching Dashboard Tabs against the Dashboard Id
            const fetchingTabs = await fetchingDashboardTabs(conDB, dashboardId)
            await rds.endConnection(conDB);

             finalResponse = {
                dashboardId: getDataFromDb[0].Id,
                dashboardName: getDataFromDb[0].DashboardName,
                type: getDataFromDb[0].Type,
                templateName: getDataFromDb[0].TemplateId,
                role: getDataFromDb[0].SecurityProfileId,
                description : getDataFromDb[0].Description,
                routingProfileIds: getRp,
                widgets: getWidgets,
                tabs: fetchingTabs
            };
            response.statusCode = 200;
            response.body = JSON.stringify(finalResponse);
            callback(null, response);

        }
        else {
            await rds.endConnection(conDB);
            response.statusCode = 404;
            response.body = JSON.stringify(finalResponse);
            callback(null, response);
        }



    }
    catch (error) {
        console.log("Error in getting dashboard design:",{error, userId: event.headers?.userid || null,dashboardId:event.pathParameters.dashboardId || null});
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};



async function fetchingDashboardData(conDB, data) {

    const queryToFetchDashboardData = `SELECT Id,Name As DashboardName, Type,TemplateId,SecurityProfileId,Description  FROM DashboardDesign WHERE Id = ?`;
    const resultOfDashboardData = await rds.getRecordFromRDS(conDB, queryToFetchDashboardData, [data]);
    return resultOfDashboardData;

}

async function fetchingRoutingProfile(conDB, data) {

    const queryToFetchRpData = `SELECT drp.RoutingProfileId, rp.Name FROM DashboardRoutingProfile drp
                                INNER JOIN Routing_Profile rp
                                ON drp.RoutingProfileId = rp.RoutingProfileId
                                where drp.DashboardId = ?`;
    const resultOfRp = await rds.getRecordFromRDS(conDB, queryToFetchRpData, [data]);
    return resultOfRp;

}


async function fetchingWidgets(conDB, data) {

    const queryToFetchWidgetData = `SELECT Name AS name, Position AS position FROM DashboardWidget WHERE DashboardId = ?`;
    const resultOfWidget = await rds.getRecordFromRDS(conDB, queryToFetchWidgetData, [data]);
    return resultOfWidget;

}

async function fetchingDashboardTabs(conDB, data) {

    const queryToFetchDashboardTabs = `SELECT Id AS id, TabName AS tabName, Link As link,isEnabled,isQuickLink,openingType,tabColor,textColor FROM DashboardTab WHERE DashboardId = ?`;
    const resultOfDashboardTabs = await rds.getRecordFromRDS(conDB, queryToFetchDashboardTabs, [data]);
    return resultOfDashboardTabs;

}
