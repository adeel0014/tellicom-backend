const { ListSecurityProfilesCommand } = require("@aws-sdk/client-connect");
const {deleteExtraResources} = require("./deleteExtraResources");
const rds = require("rds");

exports.listAndSaveSecurityProfiles = async (params) => {
  const securityProfiles = [];

  try {
    const { connectClient, connectInstanceId, delay, syncStartedTime } = params;
    let nextToken;

    do {
      const params = {
        InstanceId: connectInstanceId,
        NextToken: nextToken,
        MaxResults: 250
      };

      const command = new ListSecurityProfilesCommand(params);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      securityProfiles.push(...response.SecurityProfileSummaryList);
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);
    if (securityProfiles.length) {
      // Delete extra resources
      const securityProfileIds = securityProfiles.map(obj => obj.Id);
      await deleteExtraResources(params, 'Security_Profile', 'SecurityProfileId', securityProfileIds);
      await updateTotalCount(params.dbConnection, securityProfileIds.length, 'SecurityProfile');
      for await (const securityProfile of securityProfiles) {
        const data = [
          [`${securityProfile.Id}`, `${securityProfile.Name}`, syncStartedTime, false]
        ];
        await saveSecurityProfile(params.dbConnection, data, );
      }
      console.log(`Total Security Profiles: ${securityProfiles.length} synced`);
    } else {
      console.log("No security profiles found in Amazon Connect");
    }
    return { total: securityProfiles.length };
  } catch (error) {
    // Log and rethrow any exceptions
    console.error("Exception while fetching security profiles from Amazon Connect: ", error);
    throw error;
  }
};

const saveSecurityProfile = async (dbConnection, securityProfileData) => {
  try {
    const insertQuery = `INSERT INTO Security_Profile (SecurityProfileId, SecurityProfileName, LastModifiedTime, isDeleted)
                         VALUES ? 
                         ON DUPLICATE KEY UPDATE
                         SecurityProfileName = VALUES(SecurityProfileName),
                         LastModifiedTime = VALUES(LastModifiedTime),
                         isDeleted = VALUES(isDeleted);`;
    const result = await rds.getRecordFromRDS(dbConnection, insertQuery, [securityProfileData]);
    console.log(`Security profile(s) upserted successfully. Total: `, result.affectedRows);
    await updateSyncStatus(dbConnection, 1, 'SecurityProfile');
    return true;
  } catch (exc) {
    console.log("Exception to save security profile in DB.", {exc, securityProfileData});
    throw exc;
  }
};

const updateSyncStatus = async (dbConnection, newSynced, resourceName) => {
  try {
    // Retrieve resource details securely
    const resourceCountQuery = `SELECT Name, Total, Synced, SyncStatus FROM Connect_Resources WHERE Name = ?`;
    const resourceCountResult = await rds.getRecordFromRDS(dbConnection, resourceCountQuery, [resourceName]);
    if (resourceCountResult.length > 0) {
      const { Total, Synced, SyncStatus } = resourceCountResult[0];

      if (Total > Synced && SyncStatus !== 'done') {
        const updatedSyncedCount = Synced + newSynced;

        // Update the Synced count securely
        const updateQuery = `UPDATE Connect_Resources SET Synced = ? WHERE Name = ?`;
        await rds.getRecordFromRDS(dbConnection, updateQuery, [updatedSyncedCount, resourceName]);
        
        // Update Sync Resource Status if necessary
        await updateSyncResourceStatus(dbConnection, resourceName);
        return true;
      }
    }
    return true;
  } catch (error) {
    // Log any errors that occur during the update process
    console.error("Error updating sync status of security profile:", error);
    console.error("Error data:", { resourceName, newSynced });
    throw error; // Rethrow the error to handle it further up the call stack
  }
};

const updateTotalCount= async (dbConnection, totalCount, resourceName) => {
  try {
    const query = `UPDATE Connect_Resources SET Total = ? WHERE Name = ?`;

    // Execute the query for each resource
    const values = [totalCount, resourceName];
    await rds.getRecordFromRDS(dbConnection, query, values);

    console.log("Totals updated successfully for resources:", resourceName);
    return true;
  } catch (err) {
    console.log("Error updating totals: ", { err, totalCount, resourceName});
    throw err;
  }
};

const updateSyncResourceStatus = async (dbConnection, resourceName) => {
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
