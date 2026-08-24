const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

let dbConnection;

exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      categoryId: Joi.number().required(),
      EventType: Joi.string().optional(),
      Module: Joi.string().optional(),
      SubModule: Joi.string().optional(),
      Reason: Joi.string().optional(),
      ConfigName: Joi.string().optional(),
      CreatedBy: Joi.string().optional(),
    }).unknown(true);

    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...event.headers, ...requestBody });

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
    const userId = authClaims['custom:UserId'];

    dbConnection = await rds.createConnectionwithDB(userId, true);

    const checkWrapupQuery = `SELECT COUNT(*) AS count FROM Wrapup_Codes WHERE CategoryId = ? AND IsDeleted = 0`;

    const wrapupCheckResult = await rds.getRecordFromRDS(dbConnection, checkWrapupQuery, [value.categoryId]);

    if (wrapupCheckResult[0].count) {
      await rds.endConnection(dbConnection);
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.FORBIDDEN_403,
        "Cannot delete because the category is associated with wrap-up codes."
      );
    }

    await deleteAndDisassociateCategory(value.categoryId);

    await rds.endConnection(dbConnection);

    await sendAuditEventToSQS({ userid: userId, name: value.ConfigName || `Category-${value.categoryId}`, createdBy: value.CreatedBy || userId, EventType: value.EventType, Module: value.Module, SubModule: value.SubModule, Reason: value.Reason || "Deleted Category" });

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Category deleted successfully.",
      { categoryId: value.categoryId }
    );
  } catch (error) {
    console.error("Error deleting category:", error);

    if (dbConnection?.connection?.state !== 'disconnected') {
      await rds.endConnection(dbConnection);
    }

    if (error.message === "INVALID_CAT") {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        error.message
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

const deleteAndDisassociateCategory = async (categoryId) => {
  const deleteCategoryQuery = `UPDATE Category  SET IsDeleted = 1  WHERE CategoryId = ? AND IsDeleted = 0 `;
  const disassociateRoutingProfileQuery = `DELETE FROM RoutingProfile_Category WHERE CategoryId = ?`;

  await dbConnection.promise().beginTransaction();

  try {
    await rds.getRecordFromRDS(dbConnection, disassociateRoutingProfileQuery, [categoryId]);

    const deleteResult = await rds.getRecordFromRDS(dbConnection, deleteCategoryQuery, [categoryId]);

    if (deleteResult.affectedRows === 0) {
      throw new Error("INVALID_CAT");
    }

    await dbConnection.promise().commit();
  } catch (error) {
    if (dbConnection?.connection?.state !== 'disconnected') {
      await dbConnection.promise().rollback();
    }
    console.error("Error deleting/disassociating category:", error);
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
      Reason: data.Reason || "Deleted Category"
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
      console.log("Audit log sent to SQS for Delete");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
