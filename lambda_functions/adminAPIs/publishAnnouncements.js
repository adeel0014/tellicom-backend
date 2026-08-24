const { ApiGatewayManagementApiClient } = require("@aws-sdk/client-apigatewaymanagementapi");
const rds = require('rds');

exports.handler = async (event) => {
  try {
    console.log("Event:", event);
    // Parse the JSON body from the response
    const body = JSON.parse(event.Records[0].body);

    await processAnnouncements(body);

  } catch (error) {
    console.error("Error publishing announcement:", { error, event });
    throw error;
  }
};

const processAnnouncements = async (body) => {
  const { Id: announcementId, UserId, Action: action } = body;
  try {
    if (!announcementId) {
      console.log("Invalid announcement ID");
      return;
    }
    const { announcement, agentIds } = await fetchAnnouncementData(announcementId, UserId);
    if (!announcement || !agentIds.length) return;
    const socketIds = await getSocketConnectionIds(agentIds);
    if (socketIds.length) {
      const webSocketClient = createWebSocketClient();
      await rds.sendNotifications(webSocketClient, socketIds, {
        data: announcement,
        action: action
      });
    }
  } catch (error) {
    console.error("Error sending notifications:", { error, body });
    throw error;
  }
};

const fetchAnnouncementData = async (announcementId, UserId) => {
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(UserId, true);

    const announcement = await rds.getRecordFromRDS(
      conDB,
      `SELECT * FROM Announcements WHERE Id = ? AND IsDeleted = 0 LIMIT 1;`,
      [announcementId]
    );
    if (!announcement.length) {
      console.log("Announcement not found or deleted:", announcementId);
      await rds.endConnection(conDB);
      return { announcement: null, agentIds: [] };
    }
    let agentIds = await rds.getRecordFromRDS(
      conDB,
      `SELECT DISTINCT u.UserId FROM Users u 
       LEFT JOIN Announcements_RoutingProfile ar ON ar.RoutingProfileId = u.RoutingProfileId
       WHERE ar.AnnouncementId = ? AND u.isDeleted = 0;`,
      [announcementId]
    );
    if (!agentIds.length) {
      await rds.endConnection(conDB);
      return { announcement, agentIds: [] };
    }

    // Use a Set to store unique agentIds
    const agentIdSet = new Set(agentIds.map(({ UserId }) => UserId));

    const supervisorIds = await rds.getRecordFromRDS(
      conDB,
      `SELECT DISTINCT UserId FROM Users WHERE UserHierarchyGroupId IN (
         SELECT ParentGroupId FROM Hierarchy_Group WHERE HierarchyId IN (
         SELECT HierarchyId FROM Users WHERE UserId IN (?)))`,
      [[...agentIdSet]]
    );
    await rds.endConnection(conDB);
    if (supervisorIds.length) {
      supervisorIds.forEach(({ UserId }) => agentIdSet.add(UserId));
    }
    return { announcement, agentIds: [...agentIdSet] };
  } catch (error) {
    console.error("Error fetching announcement data:", { error, announcementId, UserId });
    if(conDB){
      await rds.endConnection(conDB);
    }
    return { announcement: null, agentIds: [] };
  }
};

const createWebSocketClient = () => {
  const endpoint = `https://${process.env.DOMAINNAME}/${process.env.STAGE}`;
  return new ApiGatewayManagementApiClient({
    endpoint
  });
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
    if(client) {
      await client.quit();
    }
    throw error;
  }
};