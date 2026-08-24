const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

let dbConnection;
exports.handler = async (event, context, callback) => {
  
  const schema = Joi.object({
    categoryId: Joi.number().optional(),
  }).unknown(true);

  const queryParameters = event.queryStringParameters || {};
  const headers = event.headers;

  const { error, value } = schema.validate({ ...headers, ...queryParameters });

  if (error) {
    console.error("Validation Error:", error.details);
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.UNPROCESSABLE_422,
      "Invalid input data.",
      error.details
    );
  }

  const authClaims = event.requestContext.authorizer.claims;
  const userId = authClaims["custom:UserId"];

  try {
    dbConnection = await rds.createConnectionwithDB(userId, true);

    const timezone = await rds.getTimezone(dbConnection);

    let sql = `
      SELECT 
        c.CategoryId, 
        c.Name,
        c.Description, 
        c.CreatedBy,
        c.UpdatedBy,
        c.CreatedDate, 
        c.UpdatedDate, 
        rpc.RoutingProfileId
      FROM 
        Category c
      LEFT JOIN 
        RoutingProfile_Category rpc 
      ON 
        c.CategoryId = rpc.CategoryId
      WHERE 
        c.IsDeleted = 0
    `;

    const queryParams = [];

    if (value.categoryId) {
      sql += " AND c.CategoryId = ?";
      queryParams.push(value.categoryId);
    }

    sql += " ORDER BY c.CategoryId DESC, rpc.RoutingProfileId ASC;";

    const rawData = await rds.getRecordFromRDS(dbConnection, sql, queryParams);


    if (!rawData || rawData.length === 0) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "No categories found for the given criteria."
      );
    }

    const groupedData = rawData.reduce((acc, row) => {
      if (!acc[row.CategoryId]) {
        acc[row.CategoryId] = {
          CategoryId: row.CategoryId,
          Description:row.Description,
          Name: row.Name,
          CreatedBy: row.CreatedBy,
          UpdatedBy: row.UpdatedBy,
          RoutingProfileIds: [],
          CreatedDate: row.CreatedDate ? moment(row.CreatedDate).tz(timezone).format() : null,
          UpdatedDate: row.UpdatedDate ? moment(row.UpdatedDate).tz(timezone).format() : null,
        };
      }

      if (row.RoutingProfileId) {
        acc[row.CategoryId].RoutingProfileIds.push(row.RoutingProfileId);
      }

      return acc;
    }, {});

    const formattedCategories = Object.values(groupedData);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Categories fetched successfully.",
      formattedCategories
    );
  } catch (err) {
    console.error("Error in handler:", err);

    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  } finally {
    if (dbConnection) {
      await rds.endConnection(dbConnection);

    }
  }
};