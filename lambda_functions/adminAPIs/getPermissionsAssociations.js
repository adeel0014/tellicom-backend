const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
      permissionId: Joi.string().required()
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.headers, ...event.queryStringParameters });

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid headers provided.",
        error.details
      );
    }

    const result = await getPermissionAssociations(value.userid, value.permissionId);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Permission associations retrieved successfully.",
      result
    );
  } catch (error) {
    console.error("Error fetching permission associations:", error);
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};

const getPermissionAssociations = async (userId, permissionId) => {
  const query = `
    SELECT 
      pa.Id as associationId,
      pa.PermissionId,
      pa.ObjectType,
      pa.ObjectId,
      p.Name as permissionName,
      p.Description as permissionDescription,
      u.UserName as userName,
      u.FirstName as firstName,
      u.LastName as lastName,
      qd.QueueName as queueName,
      rp.Name as routingProfileName
    FROM Permission_Associations pa
    INNER JOIN Permissions p ON pa.PermissionId = p.Id
    LEFT JOIN Users u ON pa.ObjectType = 'AGENT' AND pa.ObjectId = u.UserId
    LEFT JOIN Queue_Detail qd ON pa.ObjectType = 'QUEUE' AND pa.ObjectId = qd.QueueId
    LEFT JOIN Routing_Profile rp ON pa.ObjectType = 'ROUTING_PROFILE' AND pa.ObjectId = rp.RoutingProfileId
    WHERE pa.PermissionId = ?
    ORDER BY p.Name, pa.ObjectType
  `;

  try {
    const conDB = await rds.createConnectionwithDB(userId, true);
    const associations = await rds.getRecordFromRDS(conDB, query, [permissionId]);
    await rds.endConnection(conDB);
    // Group by permission
    const groupedByPermission = associations.reduce((acc, assoc) => {
      if (!acc[assoc.PermissionId]) {
        acc[assoc.PermissionId] = {
          permissionId: assoc.PermissionId,
          permissionName: assoc.permissionName,
          permissionDescription: assoc.permissionDescription,
          agentIds: [],
          queueIds: [],
          routingProfileIds: [],
        };
      }

      // Add objectId with details to appropriate array based on ObjectType
      if (assoc.ObjectType === "AGENT") {
        acc[assoc.PermissionId].agentIds.push({
          objectId: assoc.ObjectId,
          userName: assoc.userName,
          firstName: assoc.firstName,
          lastName: assoc.lastName
        });
      } else if (assoc.ObjectType === "QUEUE") {
        acc[assoc.PermissionId].queueIds.push({
          objectId: assoc.ObjectId,
          queueName: assoc.queueName
        });
      } else if (assoc.ObjectType === "ROUTING_PROFILE") {
        acc[assoc.PermissionId].routingProfileIds.push({
          objectId: assoc.ObjectId,
          routingProfileName: assoc.routingProfileName
        });
      }

      return acc;
    }, {});

    // Convert to array
    return Object.values(groupedByPermission);
  } catch (error) {
    console.error("Error fetching permission associations from DB:", { error, userId, permissionId });
    throw error;
  }
};