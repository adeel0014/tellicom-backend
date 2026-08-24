const { ConnectClient } = require("@aws-sdk/client-connect");
const rds = require("rds");

const { listUsers } = require("./listUsers");
const { listQueues } = require("./listQueues");
const { listAgentHierarchies } = require("./listAgentHierarchies");
const { listRoutingProfiles } = require("./listRoutingProfiles");
const { listAndSaveSecurityProfiles } = require("./listAndSaveSecurityProfiles");
const { listHoursOfOperations } = require("./listHourOfOperations");
const { listQuickConnects } = require("./listQuickConnects");

let dbConnection;
let connectClient;
let connectInstanceId;

exports.handler = async (event) => {
  try {
    // Get db connection, connect instance & secret manager for delay time
    for await (const record of event.Records) {
      const messageBody = JSON.parse(record.body);
      dbConnection = await rds.createConnectionwithDB(messageBody.customerId, true);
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

      // Calculate Amazon Connect APIs call limit
      connectInstanceId = secretDataResponse.SecretData.ConnectInstanceId;
      const APIsPerSecond = secretDataResponse.SecretData?.ConnectApisPerSeconds ?
        Number(secretDataResponse.SecretData?.ConnectApisPerSeconds) : 2;
      const delay = (1 / APIsPerSecond);

      const params = {
        customerId: messageBody.customerId,
        connectInstanceId: connectInstanceId,
        connectClient,
        dbConnection,
        syncStartedTime: messageBody.syncStartedTime,
        delay,
      };

      const [
        listQuickConnectsResponse,
        listHoursOfOperationsRes,
        listAgentHierarchiesRes,
        listQueueRes,
        listSecurityProfiles,
        listRoutingProfileRes
      ] = await Promise.all([
        listQuickConnects(params),
        listHoursOfOperations(params),
        listAgentHierarchies(params),
        listQueues(params),
        listAndSaveSecurityProfiles(params),
        listRoutingProfiles(params)
      ]);
      const routingProfileSyncingMaxDelay = (listRoutingProfileRes?.total * delay) + 30;
      const listUserRes = await listUsers(params, routingProfileSyncingMaxDelay);

      const syncedResources = {
        QuickConnect: { total: listQuickConnectsResponse.total, estimatedDumpTimeInSec: (listQuickConnectsResponse?.total * delay)},
        User: { total: listUserRes?.total, estimatedDumpTimeInSec: (listUserRes?.total * delay) +  routingProfileSyncingMaxDelay},
        Queue: { total: listQueueRes.total, estimatedDumpTimeInSec: (listQueueRes?.total * delay)},
        RoutingProfile: {
          total: listRoutingProfileRes.total,
          estimatedDumpTimeInSec: ((listRoutingProfileRes?.total * delay))
        },
        SecurityProfile: { total: listSecurityProfiles.total, estimatedDumpTimeInSec: (listQueueRes?.total * delay) },
        HoursOfOperation: {
          total: listHoursOfOperationsRes.total,
          estimatedDumpTimeInSec:  (listHoursOfOperationsRes?.total * delay)
        },
        AgentHierarchy: {
          total: listAgentHierarchiesRes.total,
          estimatedDumpTimeInSec: (listAgentHierarchiesRes?.total * delay)
        }
      };

      console.log("Resources count: ", syncedResources);

      await updateSyncStatus(syncedResources);

      if (dbConnection) {
        await dbConnection.end();
      }

      return true;
    }
  } catch (exc) {
    console.log("Event: ", event);
    console.log("Exception to get Amazon connect resources list: ", exc);
    if (dbConnection) {
      await dbConnection.end();
    }
    throw exc;
  }
};

const updateSyncStatus = async (syncedResources) => {
  try {
    // Extract resource names and their total values
    const resourceNames = Object.keys(syncedResources);

    if (resourceNames.length === 0) {
      console.log("No resources to update");
      return;
    }

    // Iterate over each resource and update its total value
    for (const resourceName of resourceNames) {
      const total = syncedResources[resourceName].total;
      const estimatedDumpTimeInSec = syncedResources[resourceName].estimatedDumpTimeInSec;
      const query = `UPDATE Connect_Resources SET Total = ?, SyncDuration = ? WHERE Name = ?`;

      // Execute the query for each resource
      const values = [total, estimatedDumpTimeInSec, resourceName];
      await rds.getRecordFromRDS(dbConnection, query, values);
    }

    console.log("Totals updated successfully for resources:", resourceNames);
    return true;
  } catch (err) {
    console.log("Error updating totals: ", { err, syncedResources });
    throw err;
  }
};
