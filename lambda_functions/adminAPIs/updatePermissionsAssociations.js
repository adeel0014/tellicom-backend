const Joi = require("rds/node_modules/joi");
const rds = require("rds");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

// ai_generated_code: canonical string for comparing ObjectId lists (order-insensitive, case-normalized)
function canonicalObjectIdSetString(ids) {
  if (!ids || ids.length === 0) {
    return "";
  }
  // ai_generated_code: localeCompare satisfies Sonar sort rule; order matches prior ASCII UUID sort
  return [...ids]
    .map((id) => String(id).toLowerCase())
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .join("\u0001");
}

// ai_generated_code: single SELECT for all (PermissionId, ObjectType) pairs in the payload
async function fetchExistingPermissionAssociationsMap(conDB, originalAssociations) {
  const map = new Map();
  if (!originalAssociations || originalAssociations.length === 0) {
    return map;
  }
  const whereConditions = originalAssociations.map(() => `(PermissionId = ? AND ObjectType = ?)`).join(" OR ");
  const selectParams = originalAssociations.flatMap((item) => [item.permissionId, item.objectType]);
  const selectQuery = `SELECT PermissionId, ObjectType, ObjectId FROM Permission_Associations WHERE ${whereConditions}`;
  const rows = await rds.getRecordFromRDS(conDB, selectQuery, selectParams);
  for (const row of rows || []) {
    const key = `${row.PermissionId}|${row.ObjectType}`;
    if (!map.has(key)) {
      map.set(key, []);
    }
    map.get(key).push(String(row.ObjectId).toLowerCase());
  }
  return map;
}

// ai_generated_code: groups whose ObjectId set differs from DB (those need delete + optional insert)
function getChangedPermissionAssociationGroups(originalAssociations, dbMap) {
  return originalAssociations.filter((item) => {
    const key = `${item.permissionId}|${item.objectType}`;
    const dbIds = dbMap.get(key) || [];
    return canonicalObjectIdSetString(item.objectId) !== canonicalObjectIdSetString(dbIds);
  });
}

function mapFlattenedAssociationsToResult(flattenedAssociations) {
  return flattenedAssociations.map((item) => ({
    permissionId: item.permissionId,
    objectType: item.objectType,
    objectId: item.objectId,
  }));
}

exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
      associations: Joi.array()
        .items(
          Joi.object({
            permissionId: Joi.string().uuid().required(),
            objectType: Joi.string().valid("AGENT", "QUEUE", "ROUTING_PROFILE").required(),
            objectId: Joi.array().items(Joi.string().uuid()).min(0).required(),
          })
        ).min(1).required(),
      eventType: Joi.string().optional(),
      module: Joi.string().optional(),
      subModule: Joi.string().optional(),
      reason: Joi.string().optional(),
      name: Joi.string().optional(),
      createdBy: Joi.string().optional()
    }).unknown(true);

    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...event.headers, ...requestBody });

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or headers provided.",
        error.details
      );
    }

    const { userid, associations, eventType, module, subModule, reason, name, createdBy } = value;

    // Flatten associations: expand each association with multiple object_ids
    const flattenedAssociations = associations?.flatMap((item) =>
      item.objectId.map((objectId) => ({
        permissionId: item.permissionId,
        objectType: item.objectType,
        objectId: objectId,
      }))
    );

    const upsertResult = await upsertPermissionAssociations(
      userid,
      associations,
      flattenedAssociations,
      { eventType, module, subModule, reason, name, createdBy }
    );

    // ai_generated_code: 304 when payload matches DB — no delete/insert/SQS (same idea as updateApplicationConfigurationsV2)
    if (!upsertResult.modified) {
      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        200,
        "No configuration changes detected.",
        { associations: upsertResult.associations }
      );
    }

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Permission associations updated successfully.",
      {
        associations: upsertResult.associations,
      }
    );
  } catch (error) {
    console.error("Error updating permission associations:", { error, event });
    if (error.code === "ER_DUP_ENTRY") {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "DUPLICATE_ASSOCIATION"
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

const upsertPermissionAssociations = async (userId, originalAssociations, flattenedAssociations, auditFields = {}) => {
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(userId, true);
    const timezone = await rds.getTimezone(conDB);
    const timeNow = await rds.formatTimezone(timezone, new Date());

    // ai_generated_code: read DB before transaction; no writes/SQS if everything matches payload
    const existingByPermissionAndType = await fetchExistingPermissionAssociationsMap(conDB, originalAssociations);
    const changedAssociations = getChangedPermissionAssociationGroups(originalAssociations, existingByPermissionAndType);

    if (changedAssociations.length === 0) {
      await rds.endConnection(conDB);
      return { modified: false, associations: mapFlattenedAssociationsToResult(flattenedAssociations) };
    }

    await conDB.promise().beginTransaction();
    // ai_generated_code: inner try scopes rollback to post-beginTransaction (replaces transactionStarted flag for Sonar)
    try {
      // Build WHERE conditions for deleting by permissionId + objectType only (changed groups only)
      const whereConditions = changedAssociations.map(() => `(PermissionId = ? AND ObjectType = ?)`).join(" OR ");
      const deleteQuery = `DELETE FROM Permission_Associations WHERE ${whereConditions}`;
      const deleteParams = changedAssociations.flatMap((item) => [item.permissionId, item.objectType]);

      await rds.getRecordFromRDS(conDB, deleteQuery, deleteParams);

      const flattenedChanged = changedAssociations.flatMap((item) =>
        item.objectId.map((objectId) => ({
          permissionId: item.permissionId,
          objectType: item.objectType,
          objectId: objectId,
        }))
      );

      // If flattenedAssociations is empty, just delete and return (unchanged path: already returned above)
      if (flattenedChanged.length === 0) {
        await sendAuditEventToSQS(auditFields, timeNow, userId, auditFields.createdBy);
        await conDB.promise().commit();
        await rds.endConnection(conDB);
        conDB = null;
        return { modified: true, associations: mapFlattenedAssociationsToResult(flattenedAssociations) };
      }

      const valuePlaceholders = flattenedChanged.map(() => "(UUID(), ?, ?, ?)").join(", ");
      const insertQuery = `INSERT INTO Permission_Associations (Id, PermissionId, ObjectType, ObjectId) VALUES ${valuePlaceholders}`;
      const insertParams = flattenedChanged.flatMap((item) => [item.permissionId, item.objectType, item.objectId]);

      await rds.getRecordFromRDS(conDB, insertQuery, insertParams);

      await sendAuditEventToSQS(auditFields, timeNow, userId, auditFields.createdBy);

      await conDB.promise().commit();
      await rds.endConnection(conDB);
      conDB = null;
      return { modified: true, associations: mapFlattenedAssociationsToResult(flattenedAssociations) };
    } catch (txError) {
      console.log("Transaction error, rolling back:", txError);
      await conDB.promise().rollback();
      await rds.endConnection(conDB);
      conDB = null;
      throw txError;
    }
  } catch (error) {
    console.error("Error updating permission associations:", error);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    throw error;
  }
};

const sendAuditEventToSQS = async (auditFields, timeNow, userId, createdBy) => {
  if (auditFields.eventType && auditFields.module) {
    const auditMessage = {
      UserId: userId,
      DateCreated: timeNow,
      Name: auditFields.name || 'Permission Associations',
      CreatedBy: createdBy,
      EventType: auditFields.eventType,
      Module: auditFields.module,
      SubModule: auditFields.subModule,
      Reason: auditFields.reason
    };

    const messageId = `${auditFields.module}_${auditFields.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${auditFields.module}_${auditFields.subModule}`,
      MessageDeduplicationId: messageId
    };

    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
      // Don't fail the main operation if audit logging fails
    }
  }
};

