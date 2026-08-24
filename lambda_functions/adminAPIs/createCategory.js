const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

 let dbConnection;
exports.handler = async (event, context, callback) => {
  try {
   const schema = Joi.object({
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
    const userName = authClaims['cognito:username'];
    const userId = authClaims['custom:UserId'];

    const { name, description, routingProfileIds, EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = value;


    dbConnection = await rds.createConnectionwithDB(userId, true);

  
    const validationQuery = `SELECT COUNT(CategoryId) AS count FROM Category WHERE Name = ? AND IsDeleted = 0`;
    const validationResult = await rds.getRecordFromRDS(dbConnection, validationQuery, [name]);

    if (validationResult[0].count) {
      console.log('Duplicate category name found.');
      await rds.endConnection(dbConnection);
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.FORBIDDEN_403,
        "DUP_CAT"
      );
    }

    const categoryData = { name, description, userName, routingProfileIds};

    const categoryResponse = await createAndAssociateCategory(categoryData);

    await rds.endConnection(dbConnection);

    await sendAuditEventToSQS({ userid: userId, name: ConfigName || name, createdBy: CreatedBy || userName, EventType, Module, SubModule, Reason: Reason || "Created Category" });

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Category created successfully.",
      categoryResponse
    );
  } catch (error) {
    console.log('Error in handler', {error, eventBody: event.body});
    if (dbConnection?.connection?.state !== 'disconnected') {
      await rds.endConnection(dbConnection);
    }
  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    console.log('Invalid Routing profile provided');
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.UNPROCESSABLE_422,
      "INVALID_RP"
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

const createAndAssociateCategory = async (categoryData) => {
  const createCategoryQuery = `INSERT INTO Category (Name, Description, CreatedBy) VALUES (?, ?, ?)`;
  const associateRoutingProfileQuery = `INSERT INTO RoutingProfile_Category (CategoryId, RoutingProfileId) VALUES ?`;

  await dbConnection.promise().beginTransaction();

  try {

    const categoryResult = await rds.getRecordFromRDS(dbConnection, createCategoryQuery, [
      categoryData.name,
      categoryData.description,
      categoryData.userName,
    ]);

    const associatedCategories = categoryData.routingProfileIds.map((routingProfileId) => [
      categoryResult.insertId,
      routingProfileId,
    ]);

    await rds.getRecordFromRDS(dbConnection, associateRoutingProfileQuery, [associatedCategories]);

    // Commit transaction
    await dbConnection.promise().commit();

    return {
      Id: categoryResult.insertId,
      ...categoryData,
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
      Reason: data.Reason || "Created Category"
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
      console.log("Audit log sent to SQS for Create");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
