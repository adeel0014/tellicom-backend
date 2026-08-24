const { ApiGatewayManagementApiClient } = require("@aws-sdk/client-apigatewaymanagementapi");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const moment = require('rds/node_modules/moment-timezone');
let conDB;

const validateRequest = (event) => {
  const schema = Joi.object({
    userid: Joi.string().required(),
    Id: Joi.number().required(),
    Announcement: Joi.string().required(),
    Type: Joi.string().required(),
    RoutingProfiles: Joi.array().items(Joi.string().required()).min(1).required(),
    StartDateTime: Joi.date().iso().required(),
    ExpiryDateTime: Joi.date().iso().greater(Joi.ref('StartDateTime')).required(),
    UpdatedBy: Joi.string().required(),
    EventType: Joi.string().optional(),
    Module: Joi.string().optional(),
    SubModule: Joi.string().optional(),
    Reason: Joi.string().optional(),
    ConfigName: Joi.string().optional(),
  }).unknown(true);
  const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  const { error, value } = schema.validate({ ...requestBody, ...event.headers });
  console.log("Request payload:", value);
  return { error, value, requestBody };
};

const getTimezoneOrThrow = async (conDB) => {
  const timezone = await rds.getTimezone(conDB);
  if (!timezone) {
    await rds.endConnection(conDB);
    console.log("TimeZone not found!", timezone);
    throw new Error("TimeZone not found!");
  }
  return timezone;
};

const isAnnouncementPublished = (oldAnnouncement, timeNow) => {
  return oldAnnouncement.StartDateTime < timeNow && oldAnnouncement.ExpiryDateTime > timeNow;
};

const shouldDeleteForTimeChange = (oldStartTime, newStartTime, timeNow) => {
  return oldStartTime !== newStartTime && newStartTime > timeNow;
};

const getRemovedRoutingProfiles = (oldRoutingProfileIds, newRoutingProfiles) => {
  const updatedRPSet = new Set(newRoutingProfiles);
  return { removedRPIds: oldRoutingProfileIds.filter(id => !updatedRPSet.has(id)), updatedRPSet };
};

const handlePublishedAnnouncementChanges = async (oldAnnouncement, value, startTime, timeNow) => {
  if (!isAnnouncementPublished(oldAnnouncement, timeNow)) {
    return;
  }
  
  if (shouldDeleteForTimeChange(oldAnnouncement.StartDateTime, startTime, timeNow)) {
    await processAndPublishDeleteEvent(oldAnnouncement.RoutingProfileIds, value.Id);
  }
  
  const { removedRPIds, updatedRPSet } = getRemovedRoutingProfiles(oldAnnouncement.RoutingProfileIds, value.RoutingProfiles);
  if (removedRPIds.length > 0) {
    await processAndPublishDeleteEvent(removedRPIds, value.Id, updatedRPSet);
  }
};

const shouldSkipUpdateEvent = (oldAnnouncement, startTime, expiryTime, timeNow) => {
  return oldAnnouncement.StartDateTime === startTime && 
         oldAnnouncement.ExpiryDateTime === expiryTime && 
         expiryTime < timeNow;
};

const prepareSQSIfNeeded = (timeDifferenceInSeconds, value) => {
  if (timeDifferenceInSeconds >= 900) {
    return null;
  }
  const delay = timeDifferenceInSeconds < 1 ? 0 : timeDifferenceInSeconds;
  return { sqsData: { Id: value.Id, UserId: value.userid, Action: "updateNotification" }, delay };
};

exports.handler = async (event, context, callback) => {
  try {
    const { error, value, requestBody } = validateRequest(event);
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }

    conDB = await rds.createConnectionwithDB(value.userid, true);
    const timezone = await getTimezoneOrThrow(conDB);

    const [startTime, expiryTime, timeNow, oldAnnouncement] = await Promise.all([
      rds.formatTimezone(timezone, new Date(value.StartDateTime)),
      rds.formatTimezone(timezone, new Date(value.ExpiryDateTime)),
      rds.formatTimezone(timezone, new Date()),
      getOldAnnouncementData(value.Id)
    ]);

    value.startTime = startTime;
    value.expiryTime = expiryTime;
    const timeDifferenceInSeconds = Math.floor((new Date(value.StartDateTime) - Date.now()) / 1000);

    await handlePublishedAnnouncementChanges(oldAnnouncement, value, startTime, timeNow);
    await updateAnnouncement(value);
    await rds.endConnection(conDB);
    
    requestBody.StartDateTime = startTime;
    requestBody.ExpiryDateTime = expiryTime;

    if (shouldSkipUpdateEvent(oldAnnouncement, startTime, expiryTime, timeNow)) {
      await updateUserIdInCache(value.userid);
      await sendAuditEventToSQS({
        userid: value.userid,
        name: value.ConfigName || value.Announcement,
        createdBy: value.UpdatedBy,
        EventType: value.EventType,
        Module: value.Module,
        SubModule: value.SubModule,
        Reason: value.Reason
      });
      return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcement updated successfully.", requestBody);
    }
    
    const promises = [updateUserIdInCache(value.userid)];
    const sqsConfig = prepareSQSIfNeeded(timeDifferenceInSeconds, value);
    if (sqsConfig) {
      promises.push(pushAnnouncementsInSQS(sqsConfig.sqsData, sqsConfig.delay));
    }
    await Promise.all(promises);

    await sendAuditEventToSQS({
      userid: value.userid,
      name: value.ConfigName || value.Announcement,
      createdBy: value.UpdatedBy,
      EventType: value.EventType,
      Module: value.Module,
      SubModule: value.SubModule,
      Reason: value.Reason
    });

    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcement updated successfully.", requestBody);
  } catch (error) {
    console.log("Error while updating Announcement:", { error, event: event.body });
    if (conDB) {
      await rds.endConnection(conDB);
    }
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
  }
};

// update announcement and routing profile association
const updateAnnouncement = async (announcementData) => {
  try {
    const updateSQL = `UPDATE Announcements SET  Announcement=?, Type=?, StartDateTime=?, ExpiryDateTime=?, UpdatedBy=? WHERE Id=?`;
    const deleteOldAssociationsSQL = `DELETE FROM Announcements_RoutingProfile WHERE AnnouncementId = ?;`;
    const announcementFields = [announcementData.Announcement, announcementData.Type, announcementData.startTime, announcementData.expiryTime, announcementData.UpdatedBy, announcementData.Id];
    const recordUpdated = await rds.getRecordFromRDS(conDB, updateSQL, announcementFields);
    if (recordUpdated?.affectedRows > 0) {
      await rds.getRecordFromRDS(conDB, deleteOldAssociationsSQL, [announcementData.Id]);
      if (announcementData.RoutingProfiles?.length) {
        const placeholders = announcementData.RoutingProfiles.map(() => '(?, ?)').join(',');
        const associateRoutingProfileSQL = `
                      INSERT INTO Announcements_RoutingProfile (AnnouncementId, RoutingProfileId)
                      VALUES ${placeholders};`;
        const flatValues = announcementData.RoutingProfiles.flatMap(routingProfileId => [announcementData.Id, routingProfileId]);
        await rds.getRecordFromRDS(conDB, associateRoutingProfileSQL, flatValues);
      }
    }
  } catch (error) {
    console.log("Error while updating Announcement in DB:", { error, announcementData });
    await rds.endConnection(conDB);
    throw error;
  }
};

const getOldAnnouncementData = async (announcementId) => {
  try {
    const [announcement, routingProfiles] = await Promise.all([
      rds.getRecordFromRDS(conDB, `SELECT * FROM Announcements WHERE Id = ?;`, [announcementId]),
      rds.getRecordFromRDS(conDB, `SELECT RoutingProfileId FROM Announcements_RoutingProfile WHERE AnnouncementId = ?;`, [announcementId])
    ]);
    announcement[0].StartDateTime = moment.utc(announcement[0].StartDateTime).format('YYYY-MM-DD HH:mm:ss');
    announcement[0].ExpiryDateTime = moment.utc(announcement[0].ExpiryDateTime).format('YYYY-MM-DD HH:mm:ss');
    return {
      StartDateTime: announcement[0].StartDateTime,
      ExpiryDateTime: announcement[0].ExpiryDateTime,
      RoutingProfileIds: routingProfiles.map(({ RoutingProfileId }) => RoutingProfileId)
    };
  } catch (error) {
    console.error("Error while getting old announcement data:", { error, announcementId });
    throw error;
  }
};

const pushAnnouncementsInSQS = async (announcementData, delay) => {
  try {
    const params = {
      DelaySeconds: delay, // Set the delay in seconds (e.g., 60 seconds for a 1-minute delay)
      MessageBody: JSON.stringify(announcementData),
      QueueUrl: process.env.queueUrl,
    };
    const command = new SendMessageCommand(params);
    await sqs.send(command);
  }
  catch (error) {
    console.error('Error sending message: ', { error, announcementData, delay });
    throw error;
  }
};



const getAgentAndSupervisorIds = async (routingProfileIds) => {
  const agentIdsSQL = `SELECT UserId FROM Users WHERE RoutingProfileId IN (?) AND isDeleted = 0;`;
  const supervisorIdsSQL = `SELECT DISTINCT UserId, RoutingProfileId FROM Users WHERE UserHierarchyGroupId IN (
                          SELECT ParentGroupId FROM Hierarchy_Group WHERE HierarchyId IN (
                          SELECT HierarchyId FROM Users WHERE UserId IN (?)));`;

  let agentIds = await rds.getRecordFromRDS(conDB, agentIdsSQL, [routingProfileIds]);
  if (!agentIds.length) {
    return { agentIdSet: new Set(), supervisorData: [] };
  }
  const agentIdSet = new Set(agentIds.map(agent => agent.UserId));

  const supervisorData = await rds.getRecordFromRDS(conDB, supervisorIdsSQL, [[...agentIdSet]]);
  const supervisorIds = supervisorData.map(({ UserId }) => UserId);
  supervisorIds.forEach(id => agentIdSet.add(id));

  return { agentIdSet, supervisorData };
};

const sendDeleteAnnouncementEvent = async (agentIds, announcementId) => {
  const socketIds = await getSocketConnectionIds(agentIds);
  const webSocketClient = createWebSocketClient();
  if (socketIds?.length > 0) {
    const message = {
      data: announcementId,
      action: "deleteNotification"
    };
    await rds.sendNotifications(webSocketClient, socketIds, message);
  }
};

const processAndPublishDeleteEvent = async (routingProfileIds, announcementId, updatedRPSet = null) => {
  try {
    const { agentIdSet, supervisorData } = await getAgentAndSupervisorIds(routingProfileIds);
    if (agentIdSet.size === 0) {
      console.log("No agents found, skipping announcement deletion.");
      return;
    }
    if (updatedRPSet) {
      const supervisorRps = supervisorData.map(({ RoutingProfileId }) => RoutingProfileId);
      const removedRPIdsSupervisor = supervisorRps.filter(id => !updatedRPSet.has(id));
      if (removedRPIdsSupervisor.length > 0) {
        const supervisorIds = supervisorData.map(({ UserId }) => UserId);
        supervisorIds.map((id) => agentIdSet.add(id));
      }
    }
    await sendDeleteAnnouncementEvent([...agentIdSet], announcementId);
  } catch (error) {
    console.log("Error while deleting Announcement:", { error, routingProfileIds, announcementId });
    await rds.endConnection(conDB);
    throw error;
  }
};


const getSocketConnectionIds = async (agentIds) => {
  let client;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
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
    if (client) {
      await client.quit();
    }
    throw error;
  }
};

const updateUserIdInCache = async (userId) => {
  let client;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    let customerIds = await client.get('customers');
    let customerSet = new Set(customerIds ? JSON.parse(customerIds) : []);

    // Ensure only one unique userId per customer
    customerSet.add(userId);

    await client.set('customers', JSON.stringify([...customerSet]));
    await client.quit();
  } catch (error) {
    console.error('Error updating customerId in cache:', { error, userId });
    if (client) await client.quit();
    throw error;
  }
};

const createWebSocketClient = () => {
  const endpoint = `https://${process.env.DOMAINNAME}/${process.env.STAGE}`;
  return new ApiGatewayManagementApiClient({
    endpoint
  });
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
      Reason: data.Reason || "Updated Announcement"
    };
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.auditSQSurl,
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
