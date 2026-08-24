const { DescribeHoursOfOperationCommand, ConnectClient } = require("@aws-sdk/client-connect");
const moment = require("rds/node_modules/moment");
const rds = require("rds");

let dbConnection;
let connectClient;
let secretDataResponse;
exports.handler = async (event) => {
  try {
    for await (const record of event.Records) {
      const messageBody = JSON.parse(record.body);
      console.log({ messageBody });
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
        describeAndSaveHoursOfOperation(connectInstanceId, messageBody, messageBody.syncStartedTime),
        rds.sleep(messageBody.delay)
      ]);

      if (dbConnection) {
        await rds.endConnection(dbConnection);
      }
    }
    return true;
  } catch (err){
    console.log("Exception to describe hours of operation.", err, event);
    if (dbConnection) {
      await rds.endConnection(dbConnection);
    }
    throw err;
  }
};


const describeAndSaveHoursOfOperation = async (connectInstanceId, messageBody, syncStartedTime) => {
  try {
    const command = new DescribeHoursOfOperationCommand({
      InstanceId: connectInstanceId,
      HoursOfOperationId: messageBody.data.Id
    });
    const response = await connectClient.send(command);

    if (response.HoursOfOperation) {
      await saveHoursOfOperation(messageBody, response.HoursOfOperation, syncStartedTime);
    } else {
      console.log('Hours of operation not found. Response', response);
    }
    return true;
  } catch (err) {
    //handle resource not found exception
    if (err.name === "ResourceNotFoundException") {
      // Optionally return or continue without throwing
      console.log("Resource not found/deleted. Id:", messageBody.data.Id);
      await subtractResourceTotalCounts(1, 'HoursOfOperation');
    } else {
      console.log("Exception to describe and save hours of operations.", err);
      throw err; // Rethrow other exceptions
    }
  }
};

const saveHoursOfOperation = async (messageBody, hoursOfOperation, syncStartedTime) => {
  const hoursOfOperationId = messageBody.data.Id;
  const { Description = null, Name, TimeZone, Config: hoursConfig } = hoursOfOperation;

  const deleteSql = `DELETE FROM Hours_Of_Operation WHERE Id = ?`;
  const insertSql = `INSERT INTO Hours_Of_Operation (Id, Name, TimeZone, Description, Day, StartTime, EndTime, UTCStartTime, UTCEndTime, LastModifiedTime)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  dbConnection = await rds.createConnectionwithDB(messageBody.customerId, true);
  await dbConnection.promise().beginTransaction();

  try {
    // Delete existing hours of operation
    await rds.getRecordFromRDS(dbConnection, deleteSql, [hoursOfOperationId]);

    const currentDate = moment().format("YYYY-MM-DD");

    // Insert each hour config individually
    for (const config of hoursConfig) {
      const startTime = `${config.StartTime.Hours}:${config.StartTime.Minutes}`;
      const endTime = `${config.EndTime.Hours}:${config.EndTime.Minutes}`;

      // Convert to UTC
      const startUtcTime = moment.tz(`${currentDate} ${startTime}`, "YYYY-MM-DD HH:mm", TimeZone).utc().format("HH:mm");
      const endUtcTime = moment.tz(`${currentDate} ${endTime}`, "YYYY-MM-DD HH:mm", TimeZone).utc().format("HH:mm");

      const fields = [hoursOfOperationId, Name, TimeZone, Description, config.Day, startTime, endTime, startUtcTime, endUtcTime, syncStartedTime];

      // Insert individual record
      await rds.getRecordFromRDS(dbConnection, insertSql, fields);
    }

    // Commit transaction
    await dbConnection.promise().commit();

    await updateResourceSyncedCounts(1, 'HoursOfOperation');
  } catch (error) {
    console.error("Error to save hoursOfOperation. Transaction failed, rolling back", error);
    // End Connection
    if (dbConnection) {
      await dbConnection.promise().rollback();
    }
    throw error; // Re-throw the error to handle it upstream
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

      if (Total > Synced && SyncStatus !== 'done') {
        const updatedSyncedCount = Synced + newSynced;

        // Update the Synced count securely
        const updateQuery = `UPDATE Connect_Resources SET Synced = ? WHERE Name = ?`;
        const result = await rds.getRecordFromRDS(dbConnection, updateQuery, [updatedSyncedCount, resourceName]);
        console.log({  
          Synced,  
          updatedSyncedCount,  
          effected: result.affectedRows});
        // Update Sync Resource Status if necessary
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
