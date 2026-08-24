const {
  DescribeRoutingProfileCommand,
  ListRoutingProfileQueuesCommand,
  ConnectClient
} = require("@aws-sdk/client-connect");
const rds = require("rds");

let dbConnection;
let connectClient;
let secretDataResponse;

exports.handler = async (event) => {
  for await (const record of event.Records) {
    const messageBody = JSON.parse(record.body);
    console.log("record", JSON.stringify(messageBody));
    try {
      if (messageBody.data.Id) {
        // Connect client & secret data
        secretDataResponse = await rds.getTokenForCrossRoleAccount(messageBody.customerId);
        if (secretDataResponse.stsResp) {
          connectClient = new ConnectClient({
            region: secretDataResponse.Region,
            credentials: {
              accessKeyId: secretDataResponse.stsResp.Credentials.AccessKeyId,
              secretAccessKey: secretDataResponse.stsResp.Credentials.SecretAccessKey,
              sessionToken: secretDataResponse.stsResp.Credentials.SessionToken,
              apiVersion: "2018-08-01"
            }
          });
        } else {
          connectClient = new ConnectClient();
        }
        const connectInstanceId = secretDataResponse.SecretData.ConnectInstanceId;
        dbConnection = await rds.createConnectionwithDB(messageBody.customerId, true);

        await Promise.all([
          describeAndSaveRoutingProfile(connectInstanceId, messageBody.data, messageBody.syncStartedTime),
          rds.sleep(messageBody.delay)
        ]);

        await syncRoutingProfileQueues(connectInstanceId, messageBody.data.Id, messageBody.delay);

      } else {
        console.log("Routing profile ID not provided");
      }
      if (dbConnection) {
        await rds.endConnection(dbConnection);
      }
      return;
    } catch (err) {
      console.log("Error to sync routing profile with its queues.", { err, event });
      if (dbConnection) {
        await rds.endConnection(dbConnection);
      }
      throw err;
    }
  }
};

const describeAndSaveRoutingProfile = async (connectInstanceId, routingProfile, lastModifiedTime) => {
  try {
    const command = new DescribeRoutingProfileCommand({
      InstanceId: connectInstanceId,
      RoutingProfileId: routingProfile.Id
    });
    const response = await connectClient.send(command);

    // For media
    let isVoiceEnabled = false;
    let voiceConcurrency = null;
    let isChatEnabled = false;
    let chatConcurrency = null;
    let isTaskEnabled = false;
    let taskConcurrency = null;
    const mediaConcurrencies = response?.RoutingProfile?.MediaConcurrencies || [];
    for (const item of mediaConcurrencies) {
      if (item.Channel === "VOICE") {
        isVoiceEnabled = true;
        voiceConcurrency = item.Concurrency;
      } else if (item.Channel === "CHAT") {
        isChatEnabled = true;
        chatConcurrency = item.Concurrency;
      } else if (item.Channel === "TASK") {
        isTaskEnabled = true;
        taskConcurrency = item.Concurrency;
      }
    }

    const routingProfileData = [
      [
        `${routingProfile.Id}`, `${routingProfile.Name}`,
        `${response?.RoutingProfile?.Description || null}`,
        `${response?.RoutingProfile?.DefaultOutboundQueueId || null}`,
        isVoiceEnabled, voiceConcurrency || null,
        isChatEnabled, chatConcurrency || null,
        isTaskEnabled, taskConcurrency || null,
        lastModifiedTime, false
      ]
    ];
    await saveRoutingProfile(routingProfileData);
  } catch (err) {
    //handle resource not found exception
    if (err.name === "ResourceNotFoundException") {
      // Optionally return or continue without throwing
      console.log("Resource not found. Id:", routingProfile.Id);
      await subtractResourceTotalCounts(1, "RoutingProfile");
    } else {
      throw err; // Rethrow other exceptions
    }
    return false;
  }
};

const syncRoutingProfileQueues = async (connectInstanceId, routingProfileId, delay) => {
  let totalRoutingProfileQueues = 0;
  let nextToken;
  do {
    const connectParams = {
      InstanceId: connectInstanceId,
      RoutingProfileId: routingProfileId,
      NextToken: nextToken,
      MaxResults: 100
    };

    const command = new ListRoutingProfileQueuesCommand(connectParams);
    const response = await connectClient.send(command);

    nextToken = response.NextToken;
    if (response?.RoutingProfileQueueConfigSummaryList?.length) {
      const associatedQueues = response.RoutingProfileQueueConfigSummaryList.map(item => ({
        QueueId: item.QueueId,
        RoutingProfileId: routingProfileId,
        Channel: item.Channel,
        Delay: item.Delay,
        Priority: item.Priority
      }));
      await saveRoutingProfileQueues(associatedQueues, routingProfileId);
      totalRoutingProfileQueues += associatedQueues.length;
    }
    if (nextToken) {
      await rds.sleep(delay);
    }
  } while (nextToken);
  console.log("Routing profile queues saved successfully. Total: ", totalRoutingProfileQueues);
  return { total: totalRoutingProfileQueues };
};

const saveRoutingProfile = async (routingProfileData) => {
  try {
    const insertQuery = `INSERT INTO Routing_Profile (RoutingProfileId, Name, Description, OutboundQueueId, 
           VoiceEnabled, VoiceConcurrency, ChatEnabled, ChatConcurrency, TaskEnabled, 
           TaskConcurrency, LastModifiedTime, isDeleted)
           VALUES ? 
                         ON DUPLICATE KEY UPDATE
                         Name = VALUES(Name),
                         Description = VALUES(Description),
                         OutboundQueueId = VALUES(OutboundQueueId),
                         
                         VoiceEnabled = VALUES(VoiceEnabled),
                         VoiceConcurrency = VALUES(VoiceConcurrency),
                         
                         ChatEnabled = VALUES(ChatEnabled),
                         ChatConcurrency = VALUES(ChatConcurrency),
                         
                         TaskEnabled = VALUES(TaskEnabled),
                         TaskConcurrency = VALUES(TaskConcurrency),
                         
                         LastModifiedTime = VALUES(LastModifiedTime),
                         isDeleted = VALUES(isDeleted)`;
    const result = await rds.getRecordFromRDS(dbConnection, insertQuery, [routingProfileData]);
    console.log(`Routing profile(s) upserted successfully. Total: `, result.affectedRows);
    await updateResourceSyncedCounts(1, "RoutingProfile");
    return true;
  } catch (exc) {
    console.log("Exception to upsert routing profile in DB.", exc);
    throw exc;
  }
};

const saveRoutingProfileQueues = async (routingProfileAndQueues, routingProfileId) => {
  try {
    await dbConnection.promise().beginTransaction();
    const deleteQuery = `DELETE FROM Queue_Routing_Profile WHERE RoutingProfileId=?`;
    await rds.getRecordFromRDS(dbConnection, deleteQuery, [routingProfileId]);

    for await (const routingProfileAndQueue of routingProfileAndQueues) {
      const routingProfileQueueData = [
        `${routingProfileAndQueue.QueueId}`, `${routingProfileAndQueue.RoutingProfileId}`,
        `${routingProfileAndQueue.Channel}`, `${routingProfileAndQueue.Delay}`,
        `${routingProfileAndQueue.Priority}`, false
      ];

      const insertQuery = `INSERT INTO Queue_Routing_Profile 
          (QueueId, RoutingProfileId, Channel, Delay, Priority, isDeleted)
           VALUES(?, ?, ?, ?, ?, ?)`;
      await rds.getRecordFromRDS(dbConnection, insertQuery, routingProfileQueueData);
    }
    await dbConnection.promise().commit();
    console.log(`Routing profile Queues upserted successfully`);
    return true;
  } catch (exc) {
    if (dbConnection) {
      await dbConnection.promise().rollback();
    }
    console.log("Exception to save Routing profile Queue in DB.", { exc, routingProfileAndQueues });
    throw exc;
  }
};

const updateResourceSyncedCounts = async (newSynced, resourceName) => {
  try {
    console.log("updateResourceSyncedCounts", { newSynced, resourceName });
    const changeIsolationLevel = `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`;
    await rds.getRecordFromRDS(dbConnection, changeIsolationLevel);
    await dbConnection.promise().beginTransaction();
    const resourceCountQuery = `SELECT Name, Total, Synced, SyncStatus FROM Connect_Resources WHERE Name = ? FOR UPDATE`;
    const resourceCountResult = await rds.getRecordFromRDS(dbConnection, resourceCountQuery, [resourceName]);
    if (resourceCountResult.length > 0) {
      const { Total, Synced, SyncStatus } = resourceCountResult[0];

      if (Total > Synced && SyncStatus !== "done") {
        const updatedSyncedCount = Synced + newSynced;
        const updateQuery = `UPDATE Connect_Resources SET Synced = ? WHERE Name = ?`;
        const result = await rds.getRecordFromRDS(dbConnection, updateQuery, [updatedSyncedCount, resourceName]);
        console.log({  
          Synced,  
          updatedSyncedCount,  
          effected: result.affectedRows});
        await updateSyncResourceStatus(resourceName);
      }
    }
    await dbConnection.promise().commit();
    return true;
  } catch (error) {
    await dbConnection.promise().rollback();
    console.error("Error updating synced counts:", error);
    throw error;
  }
};

const subtractResourceTotalCounts = async (totalSubtract, resourceName) => {
  try {
    const query = `
    UPDATE Connect_Resources 
      SET
    -- Update the Total column by subtracting totalSubtract; treat NULL as 0
      Total = COALESCE(Total, 0) - ? 
      WHERE Name = '${resourceName}'`;

    // Execute the query with totalSynced as the parameter for both updates
    await rds.getRecordFromRDS(dbConnection, query, [totalSubtract]);
    await updateSyncResourceStatus(resourceName);
    return true;
  } catch (error) {
    // Log any errors that occur during the update process
    console.error("Error updating total counts:", error);
    throw error; // Rethrow the error to handle it further up the call stack
  }
};

const updateSyncResourceStatus = async (resourceName) => {
  try {
    const currentTimestamp = new Date().toISOString(); // Get current timestamp
    const query = `
      UPDATE Connect_Resources
      SET
        -- Update SyncStatus to 'done' if Synced reaches Total
        SyncStatus = CASE 
          WHEN COALESCE(Synced, 0) = Total THEN 'done' 
          ELSE SyncStatus 
        END,

        -- Update SyncEndedAt if Synced reaches Total
        SyncEndedAt = CASE 
          WHEN COALESCE(Synced, 0) = Total THEN ? 
          ELSE SyncEndedAt 
        END,

        -- Update SyncDuration when resource sync is complete
        SyncDuration = CASE 
          WHEN SyncStatus = 'done' 
             AND Total IS NOT NULL 
             AND Synced IS NOT NULL 
             AND Total = Synced 
             AND SyncEndedAt IS NOT NULL 
          THEN TIMESTAMPDIFF(SECOND, SyncStartedAt, SyncEndedAt) 
          ELSE SyncDuration
        END
      WHERE Name = ?`;

    // Execute the query with current timestamp and resourceName as parameters
    return await rds.getRecordFromRDS(dbConnection, query, [currentTimestamp, resourceName]);
  } catch (error) {
    console.error("Error updating resource status:", error);
    throw error;
  }
};