const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const agentId = event.requestContext.authorizer.agentId;
    if (agentId) {
      body.objectIds.push(agentId);
    }

    const schema = Joi.object({
      userid: Joi.string().required(),
      objectTypes: Joi.array()
        .items(Joi.string().valid("AGENT", "QUEUE", "ROUTING_PROFILE"))
        .min(1)
        .required(),
      objectIds: Joi.array()
        .items(Joi.string().uuid())
        .min(1)
        .required(),
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.headers, ...body });

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or headers provided.",
        error.details
      );
    }

    const { userid, objectTypes, objectIds } = value;

    const result = await getPermissionAssociationsByFilter(userid, objectTypes, objectIds, agentId);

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

const getPermissionAssociationsByFilter = async (userId, objectTypes, objectIds, agentId) => {
  // Build dynamic WHERE conditions
  try {
    const typeConditions = objectTypes.map(() => "pa.ObjectType = ?").join(" OR ");
    const idConditions = objectIds.map(() => "pa.ObjectId = ?").join(" OR ");

    const query = `
    SELECT 
      pa.Id as associationId,
      pa.PermissionId,
      pa.ObjectType,
      pa.ObjectId,
      p.Name as permissionName,
      p.Description as permissionDescription
    FROM Permission_Associations pa
    INNER JOIN Permissions p ON pa.PermissionId = p.Id
    WHERE (${typeConditions}) AND (${idConditions})
    ORDER BY p.Name, pa.ObjectType
  `;

    const params = [...objectTypes, ...objectIds];
    const conDB = await rds.createConnectionwithDB(userId, true);
    const associations = await rds.getRecordFromRDS(conDB, query, params);
    await rds.endConnection(conDB);

    // Get unique permissions and group associated IDs
    const uniquePermissions = new Map();
    associations.forEach((assoc) => {
      if (!uniquePermissions.has(assoc.PermissionId)) {
        uniquePermissions.set(assoc.PermissionId, {
          permissionId: assoc.PermissionId,
          permissionName: assoc.permissionName,
          permissionDescription: assoc.permissionDescription,
          agentAccess: false,
          queueIds: [],
          routingProfileIds: []
        });
      }

      const permission = uniquePermissions.get(assoc.PermissionId);

      // Populate agentAccess / queueIds / routingProfileIds based on ObjectType.
      if (assoc.ObjectType === 'AGENT' && agentId && assoc.ObjectId === agentId) {
        permission.agentAccess = true;
      } else if (assoc.ObjectType === 'QUEUE' && !permission.queueIds.includes(assoc.ObjectId)) {
        permission.queueIds.push(assoc.ObjectId);
      } else if (assoc.ObjectType === 'ROUTING_PROFILE' && !permission.routingProfileIds.includes(assoc.ObjectId)) {
        permission.routingProfileIds.push(assoc.ObjectId);
      }
    });

    return Array.from(uniquePermissions.values());
  } catch (error) {
    console.error("Error fetching permission associations from DB:", error);
    throw error;
  }
};

