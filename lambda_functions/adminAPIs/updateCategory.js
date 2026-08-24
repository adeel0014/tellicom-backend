const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

let dbConnection;
exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      categoryId: Joi.number().required(),
      name: Joi.string().required(),
      description: Joi.string().allow(null, "").default(null),
      routingProfileIds: Joi.array().items(Joi.string().uuid()).min(1).required(),
      EventType: Joi.string().optional(),
      Module: Joi.string().optional(),
      SubModule: Joi.string().optional(),
      Reason: Joi.string().optional(),
      ConfigName: Joi.string().optional(),
      CreatedBy: Joi.string().optional(),
    }).unknown(true);

    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const headers = event.headers;
    const { error, value } = schema.validate({ ...headers, ...requestBody });

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid input data.",
        error.details
      );
    }

    const authClaims = event.requestContext.authorizer.claims;
    const userName = authClaims["cognito:username"];
    const userId = authClaims["custom:UserId"];

    const { categoryId, name, description, routingProfileIds, EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = value;

    dbConnection = await rds.createConnectionwithDB(userId, true);

    const validationQuery = `SELECT COUNT(CategoryId) AS count FROM Category WHERE Name = ? AND CategoryId != ?`;
    const validationResult = await rds.getRecordFromRDS(dbConnection, validationQuery, [name, categoryId]);

    if (validationResult[0].count) {
      await rds.endConnection(dbConnection);
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.FORBIDDEN_403,
        "DUP_RP"
      );
    }

    const categoryData = { categoryId, name, description, userName, routingProfileIds };
    await updateAndAssociateCategory(categoryData);

    await rds.endConnection(dbConnection);

    await sendAuditEventToSQS({ userid: userId, name: ConfigName || name, createdBy: CreatedBy || userName, EventType, Module, SubModule, Reason: Reason || "Updated Category" });

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Category updated successfully.",
      { 
        Id: categoryId, 
        name, 
        description, 
        routingProfileIds, 
        updatedBy: userName 
      }
    );
  } catch (error) {
    console.error("Error updating category:", error);
    if (dbConnection?.connection?.state !== 'disconnected') {
      await rds.endConnection(dbConnection);
    }
    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      console.log('Invalid Category/Routing profile provided');
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "INVALID_RP_CAT"
      );
    }

    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};

const updateAndAssociateCategory = async (categoryData) => {
  const updateCategoryQuery = `UPDATE Category SET Name = ?, Description = ?, UpdatedBy = ? WHERE CategoryId = ?`;
  const deleteOldAssociationsQuery = `DELETE FROM RoutingProfile_Category WHERE CategoryId = ?`;
  const associateRoutingProfileQuery = `INSERT INTO RoutingProfile_Category (CategoryId, RoutingProfileId) VALUES ?`;

  await dbConnection.promise().beginTransaction();

  try {
    const { categoryId, name, description, userName, routingProfileIds }=  categoryData;
    
    await rds.getRecordFromRDS(dbConnection, deleteOldAssociationsQuery, [categoryId]);

    const associatedCategories = routingProfileIds.map((routingProfileId) => [
      categoryId,
      routingProfileId,
    ]);

    await Promise.all([
      rds.getRecordFromRDS(dbConnection, updateCategoryQuery, [
        name, description, userName, categoryId
      ]),
      rds.getRecordFromRDS(dbConnection, associateRoutingProfileQuery, [associatedCategories])
    ]);

    await dbConnection.promise().commit();
    return {
      Id: categoryId,
      name: categoryData.name,
      description: categoryData.description,
      routingProfileIds: categoryData.routingProfileIds,
      updatedBy: categoryData.userName,
    };
  } catch (error) {
    console.error("Error creating/associating category:", error);
    if (dbConnection?.connection?.state !== 'disconnected') {
      await dbConnection.promise().rollback();
    }
    throw error;
  }
};

const sendAuditEventToSQS = async (data) => {
  if (data.EventType && data.Module) {
    const auditMessage = {
      UserId: data.userid,
      DateCreated: new Date().toISOString(),
      Name: data.name,
      CreatedBy: data.createdBy,
      EventType: data.EventType,
      Module: data.Module,
      SubModule: data.SubModule,
      Reason: data.Reason || "Updated Category"
    };
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${data.Module}_${data.SubModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS for Update");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
