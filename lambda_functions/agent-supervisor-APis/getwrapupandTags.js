const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require("rds/node_modules/moment-timezone");

let dbConnection;

exports.handler = async (event, context, callback) => {
  console.log("Event received:", JSON.stringify(event));

  const schema = Joi.object({
    routingProfileId: Joi.string().uuid().required(),
  }).unknown(true);

  const queryParameters = event.queryStringParameters || {};
  const { error, value } = schema.validate({ ...event.headers, ...queryParameters });

  if (error) {
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.UNPROCESSABLE_422,
      "Invalid input data",
      error.details
    );
  }

  try {
    dbConnection = await rds.createConnectionwithDB(value.userid, true);
    const timezone = await rds.getTimezone(dbConnection);
    const categories = await fetchCategoriesByRoutingProfile(value.routingProfileId);

    if (!categories || categories.length === 0) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "No categories found"
      );
    }

    const [wrapupCodes, tags] = await Promise.all([
      fetchWrapupCodesByCategoryIds(categories.map((c) => c.CategoryId)),
      fetchTags(),
    ]);

    const response = buildResponse(categories, wrapupCodes, tags, timezone);
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Data fetched successfully",
      response
    );
  } catch (error) {
    console.error("Error in handler:", error);
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error"
    );
  } finally {
    if (dbConnection) {
      await closeDbConnection(dbConnection);
    }
  }
};

const buildResponse = (categories, wrapupCodes, tags, timezone) => {
  const categoryList = categories.map((category) => {

    const wrapups = wrapupCodes
    .filter((wrapup) => wrapup.CategoryId === category.CategoryId)
    .map((wrapup) => ({
      WrapupId: wrapup.WrapupId,
      Name: wrapup.Name,
      Description: wrapup.Description,
      CreatedBy: wrapup.CreatedBy,
      CreatedDate: wrapup.CreatedDate,
      UpdatedBy: wrapup.UpdatedBy,
      UpdatedDate: wrapup.UpdatedDate,
    }));

    if (category.CreatedDate) {
      category.CreatedDate = moment(category.CreatedDate).tz(timezone).format();
    }
    if (category.UpdatedDate) {
      category.UpdatedDate = moment(category.UpdatedDate).tz(timezone).format();
    }

    return {
      CategoryId: category.CategoryId,
      Name: category.Name,
      Description: category.Description,
      CreatedBy: category.CreatedBy,
      CreatedDate: category.CreatedDate,
      UpdatedBy: category.UpdatedBy,
      UpdatedDate: category.UpdatedDate,
      Wrapup_Codes: wrapups,
    };
  });

  const tagList = tags.map((tag) => ({
    TagId: tag.TagId,
    Name: tag.TName,
    Description: tag.TDescription,
    CreatedBy: tag.TCreatedBy,
    CreatedDate: tag.TCreatedDate,
    UpdatedBy: tag.TUpdatedBy,
    UpdatedDate: tag.TUpdatedDate,
  }));

  return {
    Categories: categoryList,
    Tags: tagList,
    Wrapup_Codes: wrapupCodes,
  };
};

const fetchRecords = async (dbConnection, query, params = []) => {
  try {
    return await rds.getRecordFromRDS(dbConnection, query, params);
  } catch (error) {
    console.error("Error fetching records:", error);
    throw error;
  }
};

const closeDbConnection = async (dbConnection) => {
  try {
    await rds.endConnection(dbConnection);
    console.log("DB connection closed successfully");
  } catch (error) {
    console.error("Error closing DB connection:", error);
  }
};

const fetchCategoriesByRoutingProfile = async (routingProfileId) => {
  const query = `
    SELECT 
      c.CategoryId, 
      c.Name, 
      c.Description, 
      c.CreatedBy, 
      c.CreatedDate, 
      c.UpdatedBy, 
      c.UpdatedDate 
    FROM Category c
    INNER JOIN RoutingProfile_Category crp 
      ON c.CategoryId = crp.CategoryId 
    WHERE crp.RoutingProfileId = ? AND c.IsDeleted = 0
    ORDER BY c.CategoryId DESC;
  `;
  return fetchRecords(dbConnection, query, [routingProfileId]);
};

const fetchWrapupCodesByCategoryIds = async (categoryIds) => {
  const query = `
    SELECT 
      wc.WrapupId, 
      wc.CategoryId, 
      wc.Name, 
      wc.Description, 
      wc.CreatedBy, 
      wc.CreatedDate, 
      wc.UpdatedBy,
      wc.UpdatedDate
    FROM Wrapup_Codes wc
    WHERE wc.CategoryId IN (?) AND wc.IsDeleted = 0;
  `;
  return fetchRecords(dbConnection, query, [categoryIds]);
};

const fetchTags = async () => {
  const query = `
    SELECT 
      t.TagId, 
      t.Name AS TName, 
      t.Description AS TDescription, 
      t.CreatedBy AS TCreatedBy, 
      t.CreatedDate AS TCreatedDate, 
      t.UpdatedBy AS TUpdatedBy, 
      t.UpdatedDate AS TUpdatedDate 
    FROM Tag t
    WHERE t.IsDeleted = 0
    ORDER BY t.TagId DESC;
  `;
  return fetchRecords(dbConnection, query);
};
