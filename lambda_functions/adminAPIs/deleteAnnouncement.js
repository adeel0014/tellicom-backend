const { ApiGatewayManagementApiClient } = require("@aws-sdk/client-apigatewaymanagementapi");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;
exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
      Id: Joi.number().required(),
      EventType: Joi.string().optional(),
      Module: Joi.string().optional(),
      SubModule: Joi.string().optional(),
      Reason: Joi.string().optional(),
      ConfigName: Joi.string().optional(),
      CreatedBy: Joi.string().optional(),
    }).unknown(true);
    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...requestBody, ...event.headers });
    console.log("value:", value);
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }
    const { agentIds, isDeleted } = await deleteAnnouncementAndGetIds(value.userid, value.Id);

    await sendAuditEventToSQS({
      userid: value.userid,
      name: value.ConfigName || `Announcement-${value.Id}`,
      createdBy: value.CreatedBy || value.userid,
      EventType: value.EventType,
      Module: value.Module,
      SubModule: value.SubModule,
      Reason: value.Reason
    });

    if (!agentIds.length && isDeleted) {
      return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcement has been deleted successfully.");
    }
    const socketIds = await getSocketConnectionIds(agentIds);
    const webSocketClient = createWebSocketClient();
    if (socketIds?.length > 0) {
      const message = {
        data: value.Id,
        action: "deleteNotification"
      };
      await rds.sendNotifications(webSocketClient, socketIds, message);
    }
    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcement has been deleted successfully.");
  } catch (error) {
    console.log("Error while deleting Announcement:", { error, event: event.body });
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
  }
};
// Delete announcement and routing profiles Association and fetch agentIds
const deleteAnnouncementAndGetIds = async (userId, announcementId) => {
  try {
    const deleteSQL = `DELETE FROM Announcements WHERE Id = ?;`;
    const disassociateRoutingProfileSQL = `DELETE FROM Announcements_RoutingProfile WHERE AnnouncementId = ?;`;
    const isexpiredSQL = `SELECT CASE 
                            WHEN ? > ExpiryDateTime THEN 1 
                            ELSE 0 
                            END AS isExpired
                            FROM Announcements WHERE Id = ?;`;
    conDB = await rds.createConnectionwithDB(userId, true);
    const timezone = await rds.getTimezone(conDB);
    const timeNow = await rds.formatTimezone(timezone, new Date());
    const isexpired = await rds.getRecordFromRDS(conDB, isexpiredSQL, [timeNow, announcementId]);
    if (isexpired[0]?.isExpired === 1) {
      await rds.getRecordFromRDS(conDB, disassociateRoutingProfileSQL, [announcementId]);
      const deleteAnnouncement = await rds.getRecordFromRDS(conDB, deleteSQL, [announcementId]);
      if (deleteAnnouncement.affectedRows === 0) {
        await rds.endConnection(conDB);
        console.log("Invalid Announcement Id provided!");
        throw new Error("Invalid Announcement Id provided!");
      }
      await rds.endConnection(conDB);
      return { agentIds: [], isDeleted: true };
    }
    const dbPromises = [
      getAgentAndSupervisorIds(announcementId),
      rds.getRecordFromRDS(conDB, disassociateRoutingProfileSQL, [announcementId]),
      rds.getRecordFromRDS(conDB, deleteSQL, [announcementId])
    ];
    const [agentIds, , deleteAnnouncement] = await Promise.all(dbPromises);
    await rds.endConnection(conDB);
    
    if (deleteAnnouncement.affectedRows === 0) {
      console.log("Invalid Announcement Id provided!");
      throw new Error("Invalid Announcement Id provided!");
    }

    return { agentIds: agentIds?.length ? agentIds : [], isDeleted: true }; // Return unique agentIds as an array
  } catch (error) {
    console.log("Error while deleting Announcement:", { error, userId, announcementId });
    await rds.endConnection(conDB);
    throw error;
  }
};

const getAgentAndSupervisorIds = async (announcementId) => {
  const agentIdsSQL = `SELECT DISTINCT u.UserId FROM Users u LEFT JOIN Announcements_RoutingProfile ar 
                  ON ar.RoutingProfileId = u.RoutingProfileId WHERE ar.AnnouncementId = ? AND u.isDeleted = 0;`;
  const supervisorIdsSQL = `SELECT DISTINCT UserId FROM Users WHERE UserHierarchyGroupId IN (
                        SELECT ParentGroupId FROM Hierarchy_Group WHERE HierarchyId IN (
                        SELECT HierarchyId FROM Users WHERE UserId IN (?)));`;
  let agentIds = await rds.getRecordFromRDS(conDB, agentIdsSQL, [announcementId]);
  if (!agentIds.length) {
    return [];
  }
  const agentIdSet = new Set(agentIds.map(agent => agent.UserId));

  let supervisorIds = await rds.getRecordFromRDS(conDB, supervisorIdsSQL, [[...agentIdSet]]);
  supervisorIds = supervisorIds.map(({ UserId }) => UserId);
  supervisorIds.forEach(id => agentIdSet.add(id));

  return  Array.from(agentIdSet);
};

const createWebSocketClient = () => {
    const endpoint = `https://${process.env.DOMAINNAME}/${process.env.STAGE}`;
    return new ApiGatewayManagementApiClient({
        endpoint
    });
};

const getSocketConnectionIds = async (agentIds) => {
  try {
    const  client = await rds.getCacheConnection(process.env.cacheURL);
    const connectionIds = [];
    for (const agentId of agentIds) {
      const agentData = await client.get(agentId);
      const connectionId = agentData ? JSON.parse(agentData).connectionId : null;
      if (connectionId) {
        connectionIds.push(connectionId);
      }
    }
    await client.quit();
    return connectionIds;
  } catch (error) {
    console.error("Error fetching connectionId:", { error, agentIds });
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
      Reason: data.Reason || "Deleted Announcement"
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
