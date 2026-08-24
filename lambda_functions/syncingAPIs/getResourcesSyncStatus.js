const moment = require("rds/node_modules/moment-timezone");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

let dbConnection;

exports.handler = async (event, context, callback) => {
  try {
    const validatedInput = validateInput(event);
    if (validatedInput.error) {
      return validatedInput.error;
    }

    dbConnection = await rds.createConnectionwithDB(validatedInput.value.userid, true);

    const statusResponse = await getSyncStatus(validatedInput.value.resources);
    if (!statusResponse) {
      return handleNoSyncData(callback);
    }

    const finalStatus = await processSyncStatus(statusResponse, validatedInput.value.resources);
    
    await closeDbConnection();
    console.log(finalStatus.syncStatus, finalStatus.response);

    return buildSuccessResponse(callback, finalStatus.syncStatus, finalStatus.response);
  } catch (err) {
    console.error("Error syncing connect resources:", { err, event });
    await closeDbConnection();
    return rds.apiExceptionResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      "Internal server error."
    );
  }
};

const validateInput = (event) => {
  const validResources = [
    "User", "RoutingProfile", "QuickConnect",
    "Queue", "HoursOfOperation", "SecurityProfile",
    "AgentHierarchy"
  ];

  const schema = Joi.object({
    userid: Joi.string().required(),
    resources: Joi.array()
      .items(Joi.string().valid(...validResources).required())
      .default(validResources)
  }).unknown(true);

  const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
  const { error, value } = schema.validate({ ...event.headers, ...requestBody });

  if (error) {
    return {
      error: rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload or header provided.",
        error.details
      )
    };
  }

  return { value };
};

const handleNoSyncData = async (callback) => {
  await closeDbConnection();
  return rds.apiSuccessResponse(
    callback,
    rds.apiResponseTypes.INFORMATION,
    rds.apiResponseCodes.OK_200,
    "No sync data found.",
    []
  );
};

const processSyncStatus = async (statusResponse, resources) => {
  let { status, response } = statusResponse;
  let syncStatus = status;

  if (status === "IN-PROGRESS") {
    const updatedStatus = await handleInProgressSync(response.resources, resources);
    if (updatedStatus) {
      ({ status, response, syncStatus } = updatedStatus);
    }
  }

  if (status === "DONE") {
    syncStatus = "DONE";
  }

  return { syncStatus, response };
};

const handleInProgressSync = async (resources, requestedResources) => {
  const isSyncDurationExceeded = await getSyncDuration();
  if (!isSyncDurationExceeded) {
    return null;
  }

  await updateSyncedResourcesByCount(resources);
  const secondaryStatusResponse = await getSyncStatus(requestedResources);
  
  if (!secondaryStatusResponse) {
    return null;
  }

  let { status, response } = secondaryStatusResponse;
  const syncStatus = status === "IN-PROGRESS" ? "FAILED" : status;
  
  return { status, response, syncStatus };
};

const closeDbConnection = async () => {
  if (dbConnection) {
    await dbConnection.end();
  }
};

const buildSuccessResponse = (callback, syncStatus, response) => {
  return rds.apiSuccessResponse(
    callback,
    rds.apiResponseTypes.INFORMATION,
    rds.apiResponseCodes.OK_200,
    syncStatus,
    response
  );
};


// Helper function to check if the sync duration exceeds the allowable approximate time
const getSyncDuration = async () => {
  try {
    const currentTimeUTC = new Date(); // Get the current time in UTC
    const query = `
      SELECT SyncStartedAt, MAX(SyncDuration) AS maxSyncDuration 
      FROM Connect_Resources
      HAVING COUNT(SyncDuration) = COUNT(*)
    `; // Query to fetch the maximum sync duration
    const result = await rds.getRecordFromRDS(dbConnection, query);

    console.log("Result for sync duration:", result);

    // If no sync duration is available, return false
    if (!result?.[0]?.maxSyncDuration) {
      return false;
    }

    // Calculate elapsed sync duration and compare with max allowable duration
    const elapsedSyncDuration = (currentTimeUTC - new Date(result[0].SyncStartedAt)) / 1000;
    return elapsedSyncDuration > (result[0].maxSyncDuration * 3); // Allow 3x buffer
  } catch (err) {
    console.error("Error getting sync duration: ", err);
    throw err;
  }
};

const updateSyncedResourcesByCount = async (syncedResources) => {
  const notDoneResources = syncedResources.filter(item => item.SyncStatus !== "done");

  // Mapping resource names to table details
  const resourceTableMapping = {
    User: { table: "Users", id: "UserId" },
    Queue: { table: "Queue_Detail", id: "QueueId" },
    RoutingProfile: { table: "Routing_Profile", id: "RoutingProfileId" },
    QuickConnect: { table: "QuickConnect", id: "QuickConnectId" },
    HoursOfOperation: { table: "Hours_Of_Operation", id: "DISTINCT Id" },
    AgentHierarchy: { table: "Hierarchy_Group", id: "HierarchyId" },
    SecurityProfile: { table: "Security_Profile", id: "SecurityProfileId" },
  };

  // Collect queries to run in batches
  const updatePromises = notDoneResources.map(async resource => {
    const mapping = resourceTableMapping[resource.Name];
    if (!mapping) return;

    const countQuery = `
      SELECT COUNT(${mapping.id}) as Total 
      FROM ${mapping.table} 
      WHERE LastModifiedTime = '${resource.SyncStartedAt}'
    `;

    const countResult = await rds.getRecordFromRDS(dbConnection, countQuery);
    const total = countResult[0]?.Total || 0;

    if (total > resource.Synced) {
      const updateQuery = `
        UPDATE Connect_Resources 
        SET Synced = ${total} 
        WHERE Name = '${resource.Name}'
      `;
      await rds.getRecordFromRDS(dbConnection, updateQuery);

      // Update sync resource status
      return updateSyncResourceStatus(resource.Name);
    }
  });

  // Execute all updates concurrently
  await Promise.all(updatePromises);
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

const getSyncStatus = async (resources) => {
  // Prepare the query to fetch resources and their sync statuses
  const placeholders = resources.map(() => "?").join(", "); // Create SQL placeholders for the resources
  const query = `SELECT * FROM Connect_Resources WHERE Name IN (${placeholders})`;
  const result = await rds.getRecordFromRDS(dbConnection, query, resources);

  if (!result || result.length === 0) {
    return false;
  }

  // Get the user's timezone for date formatting
  const timezone = await rds.getTimezone(dbConnection);

  // Format sync timestamps for each resource
  result.forEach(item => {
    if (item.SyncEndedAt) {
      item.SyncEndedAt = moment(item.SyncEndedAt).tz(timezone).format();
    }
    if (item.SyncStartedAt) {
      item.SyncStartedAt = moment(item.SyncStartedAt).tz(timezone).format();
    }
  });

  // Identify the latest sync operation
  const latestSync = result.reduce((latest, current) => {
    if (!current.SyncEndedAt) return latest; // Skip if SyncEndedAt is null or undefined
    return new Date(current.SyncEndedAt) > new Date(latest.SyncEndedAt) ? current : latest;
  }, result[0]);

  const status = result.every(item => item.SyncStatus === "done") ? "DONE" : "IN-PROGRESS";

  const response = {
    resources: result,
    latestSync: {
      SyncStartedAt: latestSync.SyncStartedAt ? moment(latestSync.SyncStartedAt).tz(timezone).format() : null,
      SyncEndedAt: latestSync.SyncEndedAt || null,
      SyncedBy: latestSync.SyncedBy || null
    }
  };
  return {
    status,
    response
  };
};
