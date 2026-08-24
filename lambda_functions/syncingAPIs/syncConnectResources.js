const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");
const sqs = new SQSClient();
let dbConnection;

exports.handler = async (event, context, callback) => {
  try {
    // Define and validate incoming request payload
    const validResources = ["User", "RoutingProfile", "QuickConnect", "Queue", "HoursOfOperation", "SecurityProfile", "AgentHierarchy"];
    const schema = Joi.object({
      userid: Joi.string().required(),
      resources: Joi.array().items(
        Joi.string().valid(...validResources).required() // Validate resources against a list of acceptable types
      ).default(validResources)
    }).unknown(true);

    const requestBody = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    const { error, value } = await schema.validate({ ...event.headers, ...requestBody });

    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }

    dbConnection = await rds.createConnectionwithDB(value.userid, true);

    // Check if syncing is allowed for the requested resources
    const response = await isSyncingAllowed(value.resources);
    if (!response) {
      // If a sync job is already in progress, respond accordingly and close the DB connection
      if(dbConnection){
        await dbConnection.end();
      }
      console.log("Sync job is already in progress");
      return rds.apiSuccessResponse(callback, rds.apiResponseTypes.FLAG, rds.apiResponseCodes.OK_200, "SYNC_INPROGRESS");
    }

    // Proceed with syncing resources and update sync status
    const username = event.requestContext.authorizer.claims['cognito:username'];
    await proceedSyncing(username, value);
    if(dbConnection){
      await dbConnection.end();
    }
    console.log('Sync job is started successfully. Resources: ', value.resources);
    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "SYNC_STARTED", {
      resources: value.resources
    });
  } catch (err) {
    if(dbConnection){
      await dbConnection.end();
    }
    console.log("Error to sync connect resources: ", {err, event});
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.EXCEPTION, "Internal server error.");
  }
};

// Check if syncing is allowed based on current sync status in the database
const isSyncingAllowed = async (resources) => {
  try {
    const placeholders = resources.map(() => '?').join(', ');
    const query = `SELECT COUNT(*) AS count FROM Connect_Resources WHERE 
                        Name IN (${placeholders}) AND SyncStatus != 'done'`;
    const result = await rds.getRecordFromRDS(dbConnection, query, resources);
    if (result[0].count !== 0) {
      // Syncing is restricted if there are pending resources
      return await getSyncDuration();
    }
    return result[0].count === 0; // Allow sync if no resources have pending statuses
  } catch (err) {
    console.log("Error checking sync status: ", { err, resources });
    throw err;
  }
};

// Initiates syncing by sending the resources and user info to SQS
const proceedSyncing = async (syncedBy, payload) => {
  try {
    const syncStartedTime = await updateSyncStatus(payload.resources, syncedBy); // Update resource status to 'in-progress'
    const params = {
      DelaySeconds: 0,
      MessageBody: JSON.stringify({
        customerId: payload.userid,
        syncStartedTime,
        resources: payload.resources // Only sync specified resources, * is used for all
      }),
      QueueUrl: process.env.sqsUrlForConnectList
    };
    const command = new SendMessageCommand(params);
    await sqs.send(command); // Send message to SQS for processing
    return true;
  } catch (err) {
    console.error("Error while sending data to the queue: ", err);
    console.log("SQS Params: ", JSON.stringify(params));
    throw err
  }
}

// Updates the status of each resource in the database to indicate syncing progress
const updateSyncStatus = async (resources, syncedBy) => {
  try {
    const currentTimestamp = new Date().toISOString();

    for (const resource of resources) {
      const query = `
        INSERT INTO Connect_Resources (Name, Total, Synced, SyncStatus, SyncedBy, SyncStartedAt, SyncEndedAt) 
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE 
          Total = VALUES(Total),
          Synced = VALUES(Synced),
          SyncStatus = VALUES(SyncStatus),  
          SyncedBy = VALUES(SyncedBy),  
          SyncStartedAt = VALUES(SyncStartedAt),  
          SyncEndedAt = VALUES(SyncEndedAt)`;

      // Prepare values for the current resource and execute the query
      const values = [resource, null, null, 'in-progress', syncedBy, currentTimestamp, null];
      await rds.getRecordFromRDS(dbConnection, query, values);
      console.log(`Sync status updated successfully for resource: ${resource.name} - `, JSON.stringify(values));
    }

    return currentTimestamp;
  } catch (err) {
    console.log("Error updating sync status for resources: ", { err, resources });
    throw err;
  }
};

// Calculate if enough time has passed since the last sync started
const getSyncDuration = async () => {
  try {
    const currentTimeUTC = new Date();
    const query = `SELECT SyncStartedAt, MAX(SyncDuration) AS maxSyncDuration 
                  FROM Connect_Resources
                  HAVING COUNT(SyncDuration) = COUNT(*)`;
    const result = await rds.getRecordFromRDS(dbConnection, query);
    if (!result?.[0]?.maxSyncDuration) {
      return false;
    }

    // Calculate elapsed sync time and return true if it exceeds threshold
    const elapsedSyncDuration = (currentTimeUTC - new Date(result[0].SyncStartedAt)) / 1000;
    return elapsedSyncDuration > (result[0].maxSyncDuration * 3);
  } catch (err) {
    console.error("Error getting sync duration: ", err);
    throw err;
  }
};
