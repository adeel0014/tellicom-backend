const rds = require("rds");

const extractRequestParams = (event) => {
  console.log('queryStringParameter: ', event.queryStringParameters);
  return {
    userId: event.headers.userid || event.headers.Userid,
    type: event.queryStringParameters.type
  };
};

const fetchCategoryTemplates = async (conDB, type) => {
  const sql = `SELECT 
              TC.*,
              RPC.RoutingProfileId,
              RP.Name AS RoutingProfileName
            FROM 
              Template_Category TC
            LEFT JOIN 
              RoutingProfileTemplateCategories RPC ON TC.Id = RPC.CategoryId
            LEFT JOIN
              Routing_Profile RP ON RPC.RoutingProfileId = RP.RoutingProfileId
            WHERE 
              TC.IsDeleted = 0 AND TC.Type = ?`;
  return await rds.getRecordFromRDS(conDB, sql, [type]);
};

const closeConnection = async (conDB, userId, type) => {
  try {
    await rds.endConnection(conDB);
  } catch (err) {
    console.log("Error in getting category templates:", {err, userId, type});
  }
};

const transformCategories = (result) => {
  const finalArray = [];
  
  for (const item of result) {
    const categoryId = item.Id;
    const existingCategory = finalArray.find(cat => cat.Id === categoryId);

    if (existingCategory) {
      if (item.RoutingProfileId) {
        existingCategory.routingProfiles.push({
          RoutingProfileId: item.RoutingProfileId,
          Name: item.RoutingProfileName
        });
      }
    } else {
      const newCategory = {
        ...item,
        routingProfiles: []
      };

      if (item.RoutingProfileId) {
        newCategory.routingProfiles.push({
          RoutingProfileId: item.RoutingProfileId,
          Name: item.RoutingProfileName
        });
      }

      finalArray.push(newCategory);
    }
  }

  finalArray.forEach(category => {
    delete category.RoutingProfileId;
    delete category.RoutingProfileName;
  });

  return finalArray;
};

const buildResponse = (response, result) => {
  const finalArray = result.length > 0 ? transformCategories(result) : [];
  
  if (result.length > 0) {
    response.statusCode = 200;
  } else {
    console.log('No Data Found');
    response.statusCode = 204;
  }
  
  response.body = JSON.stringify(finalArray);
  return response;
};

exports.handler = async (event, context, callback) => {
  const response = rds.response;
  try {
    const { userId, type } = extractRequestParams(event);
    const conDB = await rds.createConnectionwithDB(userId, true);
    const result = await fetchCategoryTemplates(conDB, type);
    await closeConnection(conDB, userId, type);
    const successResp = buildResponse(response, result);
    callback(null, successResp);
  } catch (error) {
    console.log("Error in getting category templates:", { error, event });
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify({ message: error.message || "Internal Server Error" });
    callback(null, response);
  }
};
