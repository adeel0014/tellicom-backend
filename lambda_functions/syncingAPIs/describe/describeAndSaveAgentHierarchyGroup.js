const { DescribeUserHierarchyGroupCommand, ConnectClient } = require("@aws-sdk/client-connect");
const rds = require("rds");

let dbConnection;
let connectClient;
let secretDataResponse;
exports.handler = async (event) => {
  try {
    for await (const record of event.Records) {
      const messageBody = JSON.parse(record.body);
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
        describeAndSaveHierarchyGroup(connectInstanceId, messageBody, messageBody.syncStartedTime),
        rds.sleep(messageBody.delay)
      ]);

      if (dbConnection) {
        await rds.endConnection(dbConnection);
      }
    }
    return true;
  } catch (exc) {
    console.log("Exception to describe Hierarchy Group.", { exc, event });
    if (dbConnection) {
      await rds.endConnection(dbConnection);
    }
    throw exc; // Rethrow other exceptions
  }
};

const describeAndSaveHierarchyGroup = async (connectInstanceId, messageBody, syncStartedTime) => {
  try {
    const command = new DescribeUserHierarchyGroupCommand({
      InstanceId: connectInstanceId,
      HierarchyGroupId: messageBody.data.Id
    });
    const response = await connectClient.send(command);


    let parentId = response.HierarchyGroup.Id;
    let hierarchyId, name, level;
    let hierarchyIds = [];

    if (response.HierarchyGroup.HierarchyPath.LevelOne) {
      hierarchyId = response.HierarchyGroup.HierarchyPath.LevelOne.Id;
      name = response.HierarchyGroup.HierarchyPath.LevelOne.Name;
      level = 1;
      hierarchyIds.push(response.HierarchyGroup.HierarchyPath.LevelOne.Id);

    }
    if (response.HierarchyGroup.HierarchyPath.LevelTwo) {
      parentId = response.HierarchyGroup.HierarchyPath.LevelOne.Id;
      hierarchyId = response.HierarchyGroup.HierarchyPath.LevelTwo.Id;
      name = response.HierarchyGroup.HierarchyPath.LevelTwo.Name;
      level = 2;
      hierarchyIds.push(response.HierarchyGroup.HierarchyPath.LevelTwo.Id);
    }
    if (response.HierarchyGroup.HierarchyPath.LevelThree) {
      parentId = response.HierarchyGroup.HierarchyPath.LevelTwo.Id;
      hierarchyId = response.HierarchyGroup.HierarchyPath.LevelThree.Id;
      name = response.HierarchyGroup.HierarchyPath.LevelThree.Name;
      level = 3;
      hierarchyIds.push(response.HierarchyGroup.HierarchyPath.LevelThree.Id);
    }
    if (response.HierarchyGroup.HierarchyPath.LevelFour) {
      parentId = response.HierarchyGroup.HierarchyPath.LevelThree.Id;
      hierarchyId = response.HierarchyGroup.HierarchyPath.LevelFour.Id;
      name = response.HierarchyGroup.HierarchyPath.LevelFour.Name;
      level = 4;
      hierarchyIds.push(response.HierarchyGroup.HierarchyPath.LevelFour.Id);
    }
    if (response.HierarchyGroup.HierarchyPath.LevelFive) {
      parentId = response.HierarchyGroup.HierarchyPath.LevelFour.Id;
      hierarchyId = response.HierarchyGroup.HierarchyPath.LevelFive.Id;
      name = response.HierarchyGroup.HierarchyPath.LevelFive.Name;
      level = 5;
      hierarchyIds.push(response.HierarchyGroup.HierarchyPath.LevelFive.Id);
    }

    const hierarchyGroupData = [
      [`${hierarchyId}`, `${parentId}`, `${name}`, `${level}`, syncStartedTime]
    ];
    await saveHierarchyGroup(hierarchyGroupData, hierarchyId, hierarchyIds);
    await updateResourceSyncedCounts(1, "AgentHierarchy");
    return true;
  } catch (err) {
    //handle resource not found exception
    if (err.name === "ResourceNotFoundException") {
      // Optionally return or continue without throwing
      console.log("Resource not found. Id:", messageBody.data.Id);
      await subtractResourceTotalCounts(1, "AgentHierarchy");
    } else {
      console.log("Exception to describe Hierarchy Group.", { err, messageBody });
      throw err; // Rethrow other exceptions
    }
  }
};

const saveHierarchyGroup = async (hierarchyGroupData, hierarchyId, hierarchyIds) => {

  try {
    const upsertQuery = `INSERT INTO Hierarchy_Group(HierarchyId, ParentGroupId, Name, LayerNo, LastModifiedTime) 
      VALUES ?
      ON DUPLICATE KEY UPDATE
      ParentGroupId = VALUES(ParentGroupId),
      Name = VALUES(Name),
      LayerNo = VALUES(LayerNo),
      LastModifiedTime = VALUES(LastModifiedTime);`;

    await dbConnection.promise().beginTransaction();

    const result = await rds.getRecordFromRDS(dbConnection, upsertQuery, [hierarchyGroupData]);
    console.log(`Hierarchy Group(s) created/updated successfully. Total: `, result.affectedRows);

    const deleteQuery = "DELETE from Hierarchy_Path where HierarchyId = ? ";
    await rds.getRecordFromRDS(dbConnection, deleteQuery, [hierarchyId]);

    for (const hierarchyIdItem of hierarchyIds) {
      const insertQuery = "Insert into Hierarchy_Path (HierarchyId,ParentId) values(?,?)";
      await rds.getRecordFromRDS(dbConnection, insertQuery, [hierarchyId, hierarchyIdItem]);
    }
    await dbConnection.promise().commit();

    return true;
  } catch (exc) {
    if (dbConnection) {
      await dbConnection.promise().rollback();
    }
    console.log("Exception to upsert Hierarchy Group in DB.", { exc, hierarchyId, hierarchyGroupData });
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

        // Update the Synced count securely
        const updateQuery = `UPDATE Connect_Resources SET Synced = ? WHERE Name = ?`;
        const result = await rds.getRecordFromRDS(dbConnection, updateQuery, [updatedSyncedCount, resourceName]);
        console.log({
          Synced,
          updatedSyncedCount,
          effected: result.affectedRows
        });
        // Update Sync Resource Status if necessary
        await updateSyncResourceStatus(resourceName);
      }
    } else {
      console.log("else condition executed for:", resourceName);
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