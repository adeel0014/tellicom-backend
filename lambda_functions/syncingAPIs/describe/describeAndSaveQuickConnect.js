const { DescribeQuickConnectCommand, ConnectClient } = require("@aws-sdk/client-connect");
const rds = require("rds");

let dbConnection;
let connectClient;
let redisClient = null;

exports.handler = async (event) => {
  try {
    for await (const record of event.Records) {
      const messageBody = JSON.parse(record.body);
      console.log("Record", JSON.stringify(messageBody));

      // Connect client & secret data
      const secretDataResponse = await rds.getTokenForCrossRoleAccount(messageBody.customerId);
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
        describeQuickConnectsAndSave(connectInstanceId, messageBody, messageBody.syncStartedTime),
        rds.sleep(messageBody.delay)
      ]);

      if (dbConnection) {
        await rds.endConnection(dbConnection);
      }

      // Clear cache
      await clearCache(messageBody.customerId);
    }
  } catch (exc) {
    if (dbConnection) {
      await rds.endConnection(dbConnection);
    }
    console.log("Exception to list QuickConnect.", { exc, event });
  }
};

const describeQuickConnectsAndSave = async (connectInstanceId, messageBody, lastModifiedTime) => {
  try {
    const command = new DescribeQuickConnectCommand({
      InstanceId: connectInstanceId,
      QuickConnectId: messageBody.data
    });
    const response = await connectClient.send(command);
    const quickConnectConfig = response.QuickConnect.QuickConnectConfig;
    let quickConnectAssociatedId;
    if (quickConnectConfig.QuickConnectType === "USER") {
      quickConnectAssociatedId = quickConnectConfig.UserConfig.UserId;
    } else if (quickConnectConfig.QuickConnectType === "QUEUE") {
      quickConnectAssociatedId = quickConnectConfig.QueueConfig.QueueId;
    } else if (quickConnectConfig.QuickConnectType === "PHONE_NUMBER") {
      quickConnectAssociatedId = quickConnectConfig.PhoneConfig.PhoneNumber;
    }
    const quickConnectData = [
      response.QuickConnect.QuickConnectId,
      response.QuickConnect.Name,
      response.QuickConnect?.Description || null,
      response.QuickConnect.QuickConnectARN,
      quickConnectConfig.QuickConnectType,
      quickConnectAssociatedId,
      lastModifiedTime
    ];
    await saveQuickConnect(messageBody.customerId, quickConnectData);
    return true;
  } catch (exc) {
    if (exc?.name == "ResourceNotFoundException") {
      // Optionally return or continue without throwing
      console.log("Resource not found/deleted. Id:", messageBody.data);
      await subtractResourceTotalCounts(1, "QuickConnect");
    } else {
      console.log("Exception to list QuickConnect.", exc);
      throw exc;
    }
  }
};

const saveQuickConnect = async (customerId, quickConnectData) => {
  try {
    dbConnection = await rds.createConnectionwithDB(customerId, true);
    const query = `INSERT INTO QuickConnect (QuickConnectId, Name, Description, ARN, Type, AssociationId, LastModifiedTime)
            VALUES (?,?,?,?,?,?,?)
            ON DUPLICATE KEY UPDATE
            Name = VALUES(Name),
            Description = VALUES(Description),
            ARN = VALUES(ARN),
            Type = VALUES(Type),
            AssociationId = VALUES(AssociationId),
            LastModifiedTime = VALUES(LastModifiedTime);`;
    const result = await rds.getRecordFromRDS(dbConnection, query, quickConnectData);
    console.log(`QuickConnect(s) created/updated successfully. Total: `, result.affectedRows);
    await updateResourceSyncedCounts(1, "QuickConnect");
    return true;
  } catch (exc) {
    console.log("Exception to save quickConnect in DB.", { exc, quickConnectData });
    throw exc;
  }
};


const clearCache = async (customerId) => {
  try {
    redisClient = await rds.getCacheConnection(process.env.cacheURL);
    const decryptedCustomerId = rds.decrypt(customerId);
    console.log("decrypted customer id ", customerId);
    if (redisClient) {

      await redisClient.del(decryptedCustomerId + "_QuickConnects");
      await redisClient.quit();
      console.log("Cache Cleared in Describe Quick Connect");
    } else console.log("Invalid cache url in clear cache. Url", process.env.cacheURL);
  } catch (exc) {
    if (redisClient) {
      await redisClient.quit();
    }
    console.log("Exception to clear cache in describe Quick Connects ", exc);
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
    const result = await rds.getRecordFromRDS(dbConnection, query, [totalSubtract]);
    console.log("Users Total Updated:", result.affectedRows);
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

