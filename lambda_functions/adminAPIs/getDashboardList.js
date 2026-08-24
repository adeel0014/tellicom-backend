const rds = require("rds");

let conDB;
exports.handler = async (event, context, callback) => {
    let response = rds.response;
    try {
        const userId = event.headers.userid || event.headers.Userid;
        console.log('pathParameters:', event.pathParameters);
        const data = event.pathParameters.userrole;
        const getDataFromDb = await fetchingDataFromDb(userId, data);
        if (getDataFromDb.length > 0) {
            const finalResponse = await dataManipulation(getDataFromDb);
            response.statusCode = 200;
            response.body = JSON.stringify(finalResponse);
            callback(null, response);

        }
        else {
            response.statusCode = 200;
            response.body = JSON.stringify(getDataFromDb);
            callback(null, response);
        }



    }
    catch (error) {
        console.log("Error in getting dashboard list:", {error, userId: event.headers?.userid || null,userRole:event.pathParameters.userrole || null});
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};


async function fetchingDataFromDb(userId, data) {
    conDB = await rds.createConnectionwithDB(userId, true);
    const queryToFetchRp = `Select d.Id,d.Name,d.Type, d.TemplateId,d.CreatedBy,d.UpdatedBy,d.CreatedOn,d.UpdatedOn,d.Description, drp.RoutingProfileId,
                                drp.DashboardId, r.Name As RoutingProfileName
                                from DashboardDesign d
                                LEFT JOIN DashboardRoutingProfile drp
                                ON d.Id = drp.DashboardId
								LEFT JOIN Routing_Profile r
                                ON drp.RoutingProfileId = r.RoutingProfileId
                                where SecurityProfileId = ?`
    const resultOfQuery = await rds.getRecordFromRDS(conDB, queryToFetchRp, [data]);
    await rds.endConnection(conDB);
    return resultOfQuery;

}


async function dataManipulation(getDataFromDb) {

    let dashboardObject = {};
    getDataFromDb.forEach((item) => {
        if (!dashboardObject[item.Id]) {
            dashboardObject[item.Id] = {
                dashboardId: item.Id,
                dashboardName: item.Name,
                type: item.Type,
                description: item.Description,
                templateId: item.TemplateId,
                createdBy: item.CreatedBy,
                updatedBy: item.UpdatedBy,
                createdOn: item.CreatedOn,
                updatedOn: item.UpdatedOn,
                routingProfiles: [{
                    RoutingProfileId: item.RoutingProfileId,
                    Name: item.RoutingProfileName
                }],
            };
        }
        else {
            dashboardObject[item.Id].routingProfiles.push({
                RoutingProfileId: item.RoutingProfileId,
                Name: item.RoutingProfileName
            });

        }
    });

    let getValues = Object.values(dashboardObject);
    return getValues
}