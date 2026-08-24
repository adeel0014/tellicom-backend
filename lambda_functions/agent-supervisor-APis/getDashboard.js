const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Events Params:", event.pathParameters);
    let conDB;
    let response = rds.response;
    try {
        // payload Validation
        const schema = Joi.object().keys({
            routingprofileid: Joi.string().required(),
            role: Joi.string().required(),
        }).unknown(false);

        const payload = event["pathParameters"];
        const values = schema.validate({ ...payload });
        if (values.error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or header provided.",
                values.error.details
            );
        }

        const userId = event.headers.userid || event.headers.Userid;
        conDB = await rds.createConnectionwithDB(userId, true);

        const fetchAssociatedRp = await fetchingRp(conDB, payload);
        if (fetchAssociatedRp?.length === 0) {
            await rds.endConnection(conDB);
            response.statusCode = 200;
            response.body = JSON.stringify([]);
            return callback(null, response);
        }

        // unique dashboardIds
        const dashboardIds = [...new Set(fetchAssociatedRp
            .map(rp => rp.DashboardId)
            .filter(id => id !== undefined && id !== null)
            .map(id => Number(id)))];

        if (dashboardIds.length === 0) {
            await rds.endConnection(conDB);
            response.statusCode = 200;
            response.body = JSON.stringify([]);
            return callback(null, response);
        }

        // fetch dashboard designs, widgets and tabs
        const [fetchDataForDashboardDesign, fetchDataForWidgets, fetchDataForTabs] = await Promise.all([
            fetchingDashboardData(conDB, dashboardIds, payload),
            fetchingWidgets(conDB, dashboardIds),
            fetchingDashboardTabs(conDB, dashboardIds)
        ]);

        await rds.endConnection(conDB);

        // build maps grouped by DashboardId
        const designById = (fetchDataForDashboardDesign || []).reduce((acc, dashboard) => {
            if (dashboard?.Id == null) return acc;
            acc[Number(dashboard.Id)] = {
                Id: Number(dashboard.Id),
                Name: dashboard.Name ?? null,
                Type: dashboard.Type ?? null,
                TemplateId: dashboard.TemplateId ?? null,
                Description: dashboard.Description ?? null
            };
            return acc;
        }, {});

        const widgetsByDashboard = (fetchDataForWidgets || []).reduce((acc, widget) => {
            const id = widget?.DashboardId ? Number(widget.DashboardId) : null;
            if (id === null) return acc;
            if (!acc[id]) {
                acc[id] = [];
            }
            acc[id].push(widget);
            return acc;
        }, {});

        const tabsByDashboard = (fetchDataForTabs || []).reduce((acc, tab) => {
            const id = tab?.DashboardId ? Number(tab.DashboardId) : null;
            if (id === null) return acc;
            if (!acc[id]) {
                acc[id] = [];
            }
            acc[id].push(tab);
            return acc;
        }, {});

        // create final response as an array of dashboard objects
        const finalResponseArray = dashboardIds
            .map(id => designById[id])
            .filter(Boolean)
            .map(dashboard => ({
                id: dashboard.Id,
                dashboardName: dashboard.Name,
                type: dashboard.Type,
                templateName: dashboard.TemplateId,
                description: dashboard.Description,
                widgets: widgetsByDashboard[dashboard.Id] || [],
                tabs: tabsByDashboard[dashboard.Id] || []
            }));

        response.statusCode = 200;
        response.body = JSON.stringify(finalResponseArray);
        console.log("finalResponse: ", response.body);
        return callback(null, response);
    }
    catch (error) {
        console.log({ error });
        if (conDB) await rds.endConnection(conDB);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        return callback(null, response);
    }
};

async function fetchingDashboardData(conDB, dashboardIds, payload) {
    const queryToFetchDashboardData = `Select * from DashboardDesign where Id IN (?) AND SecurityProfileId = ?`;
    const resultOfDashboardData = await rds.getRecordFromRDS(conDB, queryToFetchDashboardData, [dashboardIds, payload.role]);
    return resultOfDashboardData;
}

async function fetchingWidgets(conDB, dashboardIds) {
    const queryToFetchWidgetData = `Select Id,Name,Position As position,DashboardId from DashboardWidget where DashboardId IN (?)`;
    const resultOfWidgetData = await rds.getRecordFromRDS(conDB, queryToFetchWidgetData, [dashboardIds]);
    return resultOfWidgetData;
}

async function fetchingDashboardTabs(conDB, dashboardIds) {
    const queryToFetchTabs = `Select Id As id, TabName As tabName, DashboardId, Link, isEnabled, isQuickLink, openingType, tabColor, textColor from DashboardTab where DashboardId IN (?)`;
    const resultOfTabs = await rds.getRecordFromRDS(conDB, queryToFetchTabs, [dashboardIds]);
    return resultOfTabs;
}

async function fetchingRp(conDB, payload) {
    const queryToFetchRp = `Select * from DashboardRoutingProfile drp 
                            Inner join DashboardDesign dd On drp.DashboardId = dd.Id AND dd.SecurityProfileId = ?
                            where drp.RoutingProfileId = ?`;
    const resultOfRpQuery = await rds.getRecordFromRDS(conDB, queryToFetchRp, [payload.role, payload.routingprofileid]);
    return resultOfRpQuery;
}