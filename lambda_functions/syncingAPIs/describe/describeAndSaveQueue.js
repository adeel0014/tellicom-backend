const { DescribeQueueCommand, ConnectClient } = require("@aws-sdk/client-connect");
const rds = require("rds");

let dbConnection;
let connectClient;
let secretDataResponse;

exports.handler = async (event) => {
  try {
    for await (const record of event.Records) {
      const messageBody = JSON.parse(record.body);
      console.log("Queue ID: ", messageBody.data.Id);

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
      await Promise.all([
        describeAndSaveQueue(connectInstanceId, messageBody, messageBody.syncStartedTime),
        rds.sleep(messageBody.delay)
      ]);
    }
    if (dbConnection) {
      await rds.endConnection(dbConnection);
    }
    return true;
  } catch (exc) {
    console.log("Exception to describe queue.", exc, event);
    if (dbConnection) {
      await rds.endConnection(dbConnection);
    }
    throw exc;
  }
};

const describeAndSaveQueue = async (connectInstanceId, messageBody, lastModifiedTime) => {
  try {
    const command = new DescribeQueueCommand({ InstanceId: connectInstanceId, QueueId: messageBody.data.Id });
    const response = await connectClient.send(command);
    const queueData = [
      [
        `${messageBody.data?.Id}`, `${messageBody.data?.Name}`, `${messageBody.data?.QueueType}`,
        `${response.Queue.Status}`, `${response.Queue.HoursOfOperationId}`,
        lastModifiedTime, false
      ]
    ];
    await saveQueue(messageBody.customerId, queueData);
  } catch (err) {
    //handle resource not found exception
    if (err.name === "ResourceNotFoundException") {
      // Optionally return or continue without throwing
      console.log("Resource not found/deleted. Id:", messageBody.data.Id);
      await subtractResourceTotalCounts(1, "Queue");
    } else {
      console.log("Exception to describe and save hours of operations.", err);
      throw err; // Rethrow other exceptions
    }
  }
};
const saveQueue = async (customerId, queueData) => {
  try {
    dbConnection = await rds.createConnectionwithDB(customerId, true);
    const upsertQuery = `INSERT INTO Queue_Detail (QueueId, QueueName, QueueType, Status, HoursOfOperationId, LastModifiedTime, isDeleted)
                         VALUES ? 
                         ON DUPLICATE KEY UPDATE
                         QueueName = VALUES(QueueName),
                         QueueType = VALUES(QueueType),
                         Status = VALUES(Status),
                         HoursOfOperationId = VALUES(HoursOfOperationId),
                         LastModifiedTime = VALUES(LastModifiedTime),
                         isDeleted = VALUES(isDeleted);`;

    const result = await rds.getRecordFromRDS(dbConnection, upsertQuery, [queueData]);
    console.log(`Queue(s) upserted successfully. Total: `, result.affectedRows);
    await updateResourceSyncedCounts(1, "Queue");
    return true;
  } catch (exc) {
    console.log("Exception to upsert queue in DB.", { exc, queueData });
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