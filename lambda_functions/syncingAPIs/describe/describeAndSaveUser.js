const { ConnectClient, DescribeUserCommand } = require("@aws-sdk/client-connect");
const rds = require("rds");

let dbConnection;
let connectClient;
let secretDataResponse;

exports.handler = async (event) => {
  try {
    for await (const record of event.Records) {
      const messageBody = JSON.parse(record.body);
      console.log("Record", JSON.stringify(messageBody));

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
        describeAndSaveUser(connectInstanceId, messageBody.data, messageBody.syncStartedTime),
        rds.sleep(messageBody.delay)
      ]);

      if (dbConnection) {
        await rds.endConnection(dbConnection);
      }
    }
  } catch (err) {
    console.log("Error in syncing user: ", { err, event });
    if (dbConnection) {
      await rds.endConnection(dbConnection);
    }
    throw err;
  }
};

const describeAndSaveUser = async (connectInstanceId, userId, syncStartedTime) => {
  try {
    // Describe user
    const command = new DescribeUserCommand({ InstanceId: connectInstanceId, UserId: userId });

    const response = await connectClient.send(command);
    const userData = [
      [
        `${response.User.Id}`,
        `${response.User?.IdentityInfo?.FirstName || null}`,
        `${response.User?.IdentityInfo?.LastName || null}`,
        `${response.User.Username}`,
        `0000-00-00 00:00:00`,
        `${response.User.RoutingProfileId}`,
        `${response.User.HierarchyGroupId || null}`,
        `${response.User.SecurityProfileIds.join(",")}`,
        syncStartedTime,
        false
      ]
    ];
    await saveUser(userData);
  } catch (err) {
    if (err?.name === "ResourceNotFoundException") {
      console.log("User already deleted from the amazon connect. UserId", userId);
      if (dbConnection) {
        await subtractResourceTotalCounts(1, "User");
      }
    } else {
      console.log("Error to describe/save user: ", { err, userId });
      throw err;
    }
  }
};

const saveUser = async (userData) => {
  try {

    const insertQuery = `INSERT INTO Users (UserId, FirstName, LastName, UserName, 
            Version, RoutingProfileId, UserHierarchyGroupId, SecurityProfileIds, LastModifiedTime, isDeleted)
            VALUES ?
            ON DUPLICATE KEY UPDATE
            FirstName = VALUES(FirstName),
            LastName = VALUES(LastName),
            UserName = VALUES(UserName),
            RoutingProfileId = VALUES(RoutingProfileId),
            UserHierarchyGroupId = VALUES(UserHierarchyGroupId),
            SecurityProfileIds = VALUES(SecurityProfileIds),
            LastModifiedTime = VALUES(LastModifiedTime),
            isDeleted = VALUES(isDeleted);`;
    const result = await rds.getRecordFromRDS(dbConnection, insertQuery, [userData]);
    console.log(`User(s) created/updated successfully. Total: `, result.affectedRows);
    await updateResourceSyncedCounts(1, "User");
    return true;
  } catch (exc) {
    console.log("Exception to save user in DB.", { exc, userData });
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