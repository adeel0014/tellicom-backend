const { ConnectClient, DescribeQuickConnectCommand } = require("@aws-sdk/client-connect");
const { LambdaClient, InvokeAsyncCommand } = require("@aws-sdk/client-lambda");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const sqsClient = new SQSClient();
const lambdaClient = new LambdaClient();
const rds = require("rds");
let credentials;

exports.handler = async (event) => {
  try {
    console.log("Event:", JSON.stringify(event));

    if (event?.detail && Object.keys(event.detail).length) {
      
      // Only process if region matches the environment variable
      if (event.detail?.awsRegion === process.env.region) {
        await processConnectEvent(event.detail);
      }

      return 'Success';
    }
  } catch (error) {
    console.error('Error:', error);
    throw error;
  }
};

async function processConnectEvent(event) {
  try {
    console.log("Event Name:", event.eventName);
    const handler = eventHandlers[event.eventName];
    if (handler) {
      await handler(event);
    } else {
      console.warn(`Unhandled event: ${event.eventName}`, event);
    }
  } catch (err) {
    console.log('error in processConnectEvent : ', { err, event });
    throw err;
  }
};

const eventHandlers = {
  UpdateUserRoutingProfile: handleUpdateUserRoutingProfile,
  UpdateUserSecurityProfiles: handleUpdateUserSecurityProfiles,
  UpdateUserHierarchy: handleUpdateUserHierarchy,
  CreateSecurityProfile: handleCreateSecurityProfile,
  DeleteSecurityProfile: handleDeleteSecurityProfile,
  CreateUser: handleCreateUser,
  DeleteUser: handleDeleteUser,
  CreateQueue: handleCreateQueue,
  DeleteQueue: handleDeleteQueue,
  UpdateQueueName: handleUpdateQueueName,
  UpdateQueueHoursOfOperation: handleUpdateQueueHoursOfOperation,
  UpdateQueueStatus: handleUpdateQueueStatus,
  CreateRoutingProfile: handleCreateRoutingProfile,
  DeleteRoutingProfile: handleDeleteRoutingProfile,
  UpdateRoutingProfileName: handleUpdateRoutingProfileName,
  DisassociateRoutingProfileQueues: handleDisassociateRoutingProfileQueues,
  AssociateRoutingProfileQueues: handleAssociateRoutingProfileQueues,
  UpdateHoursOfOperation: handleUpdateHoursOfOperation,
  CreateHoursOfOperation: handleCreateHoursOfOperation,
  DeleteHoursOfOperation: handleDeleteHoursOfOperation,
  CreateQuickConnect: handleCreateQuickConnect,
  UpdateQuickConnectConfig: handleUpdateQuickConnectConfig,
  DeleteQuickConnect: handleDeleteQuickConnect,
  CreateUserHierarchyGroup: handleCreateUserHierarchyGroup,
  DeleteUserHierarchyGroup: handleDeleteUserHierarchyGroup,
  UpdateUserHierarchyGroupName: handleUpdateUserHierarchyGroupName
};


async function handleUpdateUserRoutingProfile(event) {
  console.log('User routing profile updated');
  const user = event?.requestParameters;
  await updateDetailsInDatabase('Update Users set RoutingProfileId = ? where UserId = ?', [user.RoutingProfileId, user.UserId]);
}

async function handleUpdateUserSecurityProfiles(event) {
  console.log('User security profile updated');
  const user = event?.requestParameters;
  const SecurityProfileIds = user.SecurityProfileIds.join(',');
  await updateDetailsInDatabase('Update Users set SecurityProfileIds = ? where UserId = ?', [SecurityProfileIds, user.UserId]);
}

async function handleUpdateUserHierarchy(event) {
  console.log('User hierarchy group updated');
  const { HierarchyGroupId, UserId } = event.requestParameters;
  await updateDetailsInDatabase('Update Users set UserHierarchyGroupId = ? where UserId = ?', [HierarchyGroupId, UserId]);
}

async function handleCreateSecurityProfile(event) {
  console.log('security profile created');
  const SecurityProfileId = event?.responseElements?.SecurityProfileId;
  if (!SecurityProfileId) return;
  const SecurityProfileName = event?.requestParameters?.SecurityProfileName;
  await CreateSecurityProfile('INSERT INTO Security_Profile (SecurityProfileName, SecurityProfileId) values (?,?)', { SecurityProfileName, SecurityProfileId });
}

async function handleDeleteSecurityProfile(event) {
  console.log('Security profile deleted');
  const ProfileId = event?.requestParameters?.SecurityProfileId;
  if (!ProfileId || event?.errorCode) return;
  await DeleteSecurityProfile('Update Security_Profile SET IsDeleted = 1 where SecurityProfileId = ?', { SecurityProfileId: ProfileId });
}

async function handleCreateUser(event) {
  console.log('User created');
  if (event.errorCode) return;
  const userId = event?.responseElements?.UserId;
  await sendUserToSQS('CreateUser', userId, process.env.customer_id, event?.requestParameters?.InstanceId);
}

async function handleDeleteUser(event) {
  console.log('user deleted');
  const { UserId } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Users SET isDeleted = ? WHERE UserId = ?', [1, UserId]);
}

async function handleCreateQueue(event) {
  console.log('Queue created');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping queue creation", event);
    return;
  }
  const queueID = event.responseElements?.QueueId;
  const { HoursOfOperationId, Name } = event.requestParameters;
  const command = new InvokeAsyncCommand({
    FunctionName: process.env.syncQueue,
    InvokeArgs: JSON.stringify({ queueID, HoursOfOperationId, Name })
  });
  const invokeResponse = await lambdaClient.send(command);
  if (invokeResponse) {
    console.log("create Queue lambda triggered!", { invokeResponse });
  }
}

async function handleDeleteQueue(event) {
  console.log('Queue deleted');
  if (!event?.requestParameters?.QueueId) {
    console.warn("QueueId Not Found! skipping queue deletion", event);
    return;
  }
  if (event.responseElements) return;
  const { QueueId } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Queue_Detail SET isDeleted = ? WHERE QueueId = ?', [1, QueueId]);
}

async function handleUpdateQueueName(event) {
  console.log('Queue Name Updated');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping queue name update", event);
    return;
  }
  const { QueueId, Name } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Queue_Detail SET QueueName = ? WHERE QueueId = ?', [Name, QueueId]);
}

async function handleUpdateQueueHoursOfOperation(event) {
  console.log('Queue Operation Hours Updated');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping queue HOP update", event);
    return;
  }
  const { QueueId, HoursOfOperationId } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Queue_Detail SET HoursOfOperationId = ? WHERE QueueId = ?', [HoursOfOperationId, QueueId]);
}

async function handleUpdateQueueStatus(event) {
  console.log('Queue Status Updated');
  if (event.responseElements) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping queue status update", event);
    return;
  }
  const { QueueId, Status } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Queue_Detail SET Status = ? WHERE QueueId = ?', [Status, QueueId]);
}

async function handleCreateRoutingProfile(event) {
  console.log('Routing Profile Created');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping routing profile creation", event);
    return;
  }
  if (!event?.responseElements?.RoutingProfileId) {
    console.warn("RoutingProfileId is missing, skipping routing profile creation", event);
    return;
  }
  const { Name, DefaultOutboundQueueId, Description, MediaConcurrencies, QueueConfigs } = event.requestParameters;
  const { RoutingProfileId } = event.responseElements;
  const command = new InvokeAsyncCommand({
    FunctionName: process.env.syncRoutingProfile,
    InvokeArgs: JSON.stringify({ Name, DefaultOutboundQueueId, Description, MediaConcurrencies, RoutingProfileId, QueueConfigs })
  });
  const invokeResponse = await lambdaClient.send(command);
  if (invokeResponse) {
    console.log("syncRoutingProfile lambda triggered!", { invokeResponse });
  }
}

async function handleDeleteRoutingProfile(event) {
  console.log('Routing Profile Deleted');
  if (event?.errorCode) return;
  if (!event?.requestParameters?.RoutingProfileId) {
    console.warn("RoutingProfileId not found, skipping routing profile deletion", event);
    return;
  }
  const { RoutingProfileId } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Routing_Profile SET isDeleted = ? WHERE RoutingProfileId = ?', [1, RoutingProfileId]);
}

async function handleUpdateRoutingProfileName(event) {
  console.log('Routing Profile Name Update');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping routing profile name update", event);
    return;
  }
  const { Name, RoutingProfileId } = event.requestParameters;
  await updateDetailsInDatabase('UPDATE Routing_Profile SET Name = ? WHERE RoutingProfileId = ?', [Name, RoutingProfileId]);
}

async function handleDisassociateRoutingProfileQueues(event) {
  console.log('Routing profile queues disassociated');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping disassociate routing profile queues", event);
    return;
  }
  const { QueueReferences, RoutingProfileId } = event.requestParameters;
  for (const queueRef of QueueReferences) {
    await updateDetailsInDatabase('DELETE FROM Queue_Routing_Profile WHERE QueueId = ? AND Channel = ? AND RoutingProfileId = ?', [queueRef.QueueId, queueRef.Channel, RoutingProfileId]);
  }
}

async function handleAssociateRoutingProfileQueues(event) {
  console.log('Routing profile queues associated');
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping routing profile queue association", event);
    return;
  }
  const { QueueConfigs, RoutingProfileId } = event.requestParameters;
  for (const config of QueueConfigs) {
    const { QueueReference } = config;
    const query = `INSERT INTO Queue_Routing_Profile (QueueId,RoutingProfileId,Channel,Delay,Priority)
              VALUES ('${QueueReference.QueueId}','${RoutingProfileId}', '${QueueReference.Channel}', '${config.Delay}', '${config.Priority}')`;
    await updateDetailsInDatabase(query, []);
  }
}

async function handleUpdateHoursOfOperation(event) {
  await pushToSQS('UpdateHoursOfOperation', event.requestParameters, process.env.hoursOfOpeartionQueueUrl);
}

async function handleCreateHoursOfOperation(event) {
  event.requestParameters.HoursOfOperationId = event.responseElements.HoursOfOperationId;
  await pushToSQS('CreateHoursOfOperation', event.requestParameters, process.env.hoursOfOpeartionQueueUrl);
}

async function handleDeleteHoursOfOperation(event) {
  await pushToSQS('DeleteHoursOfOperation', event.requestParameters, process.env.hoursOfOpeartionQueueUrl);
}

async function handleCreateQuickConnect(event) {
  console.log('Quick Connect Created');
  await processCreateQuickConnect(event, process.env.customer_id);
  await clearCache(process.env.customer_id);
}

async function handleUpdateQuickConnectConfig(event) {
  console.log('Quick Connect Config updated');
  await processUpdateQuickConnectConfig(event, process.env.customer_id);
  await clearCache(process.env.customer_id);
}

async function handleDeleteQuickConnect(event) {
  console.log('Quick Connect Deleted');
  if (event.errorCode) return;
  const quickConnect = event?.requestParameters;
  await updateDetailsInDatabase('DELETE FROM QuickConnect WHERE QuickConnectId = ?', [quickConnect.QuickConnectId]);
  await clearCache(process.env.customer_id);
}

async function handleCreateUserHierarchyGroup(event) {
  console.log("User Hierarchy Group Created!");
  if (event?.errorCode) return;
  const HierarchyGroupId = event?.responseElements?.HierarchyGroupId;
  await pushToSQS('CreateUserHierarchyGroup', { event, HierarchyGroupId }, process.env.hierarchyGroupQueueURL);
}

async function handleDeleteUserHierarchyGroup(event) {
  console.log("User Hierarchy Group Deleted!");
  if (event?.errorCode) return;
  const HierarchyGroupId = event?.requestParameters?.HierarchyGroupId;
  await pushToSQS('DeleteUserHierarchyGroup', { event, HierarchyGroupId }, process.env.hierarchyGroupQueueURL);
}

async function handleUpdateUserHierarchyGroupName(event) {
  console.log("User Hierarchy GroupName Updated!");
  if (event?.errorCode) return;
  if (!event?.requestParameters) {
    console.warn("requestParameters is undefined, skipping hierarchy group name update", event);
    return;
  }
  const { Name, HierarchyGroupId } = event.requestParameters;
  await pushToSQS('UpdateUserHierarchyGroupName', { event, HierarchyGroupId, Name }, process.env.hierarchyGroupQueueURL);
}

async function updateDetailsInDatabase(query, data) {
  let con;
  try {
    credentials = await rds.getSecret(process.env.secretName);
    con = await rds.createConnectionwithDB(JSON.parse(credentials));
    const dataUpdated = await rds.getRecordFromRDS(con, query, [...data]);
    console.log("Records updated in DB:",{ dataUpdated });
  }
  catch (err) {
    console.log('error in updateDetailsInDatabase : ', { err, query, data });
  }
  finally {
    if (con) await rds.endConnection(con);
  }
}

async function CreateSecurityProfile(query, data) {
  try {
    const db_creds = await rds.getSecret(process.env.secretName);
    const con = await rds.createConnectionwithDB(JSON.parse(db_creds));
    const securityProfileCreated = await rds.getRecordFromRDS(con, query, [data.SecurityProfileName, data.SecurityProfileId]);
    await rds.endConnection(con);
    console.log("Security Profile Created:", { securityProfileCreated });
  }
  catch (err) {
    console.log('error in CreateSecurityProfile : ', err.message ?? JSON.stringify(err));
  }
}

async function DeleteSecurityProfile(query, data) {
  try {
    const db_creds = await rds.getSecret(process.env.secretName);
    const con = await rds.createConnectionwithDB(JSON.parse(db_creds));
    const securityProfileDeleted = await rds.getRecordFromRDS(con, query, [data.SecurityProfileId]);
    await rds.endConnection(con);
    console.log("Security Profile Deleted:", { securityProfileDeleted });
  }
  catch (err) {
    console.log('error in DeleteSecurityProfile : ', { err, query, data });
  }
}

const pushToSQS = async (eventName, data, queueUrl) => {
  try {
    const params = {
      MessageBody: JSON.stringify({
        action: eventName,
        data: data
      }),
      // eslint-disable-next-line no-undef
      QueueUrl: queueUrl
    };
    const command = new SendMessageCommand(params);
    await sqsClient.send(command);

    return true;
  }
  catch (exc) {
    console.log("Unable to push data in SQS", { exc, eventName, data, queueUrl });
    throw exc;
  }
};

const sendUserToSQS = async (eventName, userId, customerId, InstanceId) => {
  try {
    const params = {
      MessageBody: JSON.stringify({
        action: eventName,
        agentId: userId,
        customerId,
        InstanceId,
        delay: 150
      }),
      // eslint-disable-next-line no-undef
      QueueUrl: process.env.syncUser
    };
    const command = new SendMessageCommand(params);
    await sqsClient.send(command);

    return true;
  }
  catch (exc) {
    console.log("Unable to push data in SQS", { exc, eventName, userId, customerId, InstanceId });
    throw exc;
  }
};
async function processCreateQuickConnect(event, customerId) {
  if (!event.errorCode) {
    const quickConnect = {};
    quickConnect.name = event?.requestParameters.Name;
    quickConnect.type = event?.requestParameters.QuickConnectConfig.QuickConnectType;
    if (quickConnect.type == 'QUEUE')
      quickConnect.id = event?.requestParameters.QuickConnectConfig.QueueConfig.QueueId;
    else if (quickConnect.type == 'USER')
      quickConnect.id = event?.requestParameters.QuickConnectConfig.UserConfig.UserId;
    quickConnect.ARN = event?.responseElements.QuickConnectARN;
    quickConnect.quickConnectId = event?.responseElements.QuickConnectId;
    console.log("Quick Connect Details: ", quickConnect);
    let query = `INSERT INTO QuickConnect (QuickConnectId,Name,ARN,Type,AssociationId) VALUES (?,?,?,?,?)`;
    await updateDetailsInDatabase(query, [quickConnect.quickConnectId, quickConnect.name, quickConnect.ARN, quickConnect.type, quickConnect.id]);
  }
}

function extractInstanceId(encodedArn) {
  const decodedArn = decodeURIComponent(encodedArn);
  return decodedArn?.split("instance/")[1] || null;
}

async function processUpdateQuickConnectConfig(event, customerId) {
  if (!event.errorCode) {
    const eventTime = event?.eventTime;
    const quickConnect = event?.requestParameters;
    const type = quickConnect.QuickConnectConfig.QuickConnectType;
    const quickConnectId = quickConnect?.QuickConnectId;
    const instanceId = extractInstanceId(quickConnect?.InstanceId);

    if (type !== 'PHONE_NUMBER') {
      const { name, description, arn } = await getQuickConnectDetails(quickConnectId, instanceId);
      const configDetails = processQuickConnectType(type, quickConnect);
      let query = `UPDATE QuickConnect SET Type = ?, AssociationId = ?,Name = ?, Description = ?, ARN = ?, LastModifiedTime = ? WHERE QuickConnectId = ?`;
      await updateDetailsInDatabase(query, [configDetails.type, configDetails.id, name, description, arn, eventTime, quickConnect.QuickConnectId]);
    }
  }
}

async function getQuickConnectDetails(quickConnectId, instanceId) {
  try {
    const client = new ConnectClient();
    const params = {
      InstanceId: instanceId,
      QuickConnectId: quickConnectId
    };
    const command = new DescribeQuickConnectCommand(params);
    const response = await client.send(command);
    const name = response.QuickConnect?.Name || null;
    const description = response.QuickConnect?.Description || null;
    const arn = response.QuickConnect?.QuickConnectARN || null;
    console.log("Retrieved Quick Connect Details:", { name, description, arn });

    return { name, description, arn };
  } catch (error) {
    console.error("Error fetching Quick details:", { error, quickConnectId, instanceId });
    return { name: null, description: null, arn: null };
  }
}
function processQuickConnectType(type, quickConnect) {
  console.log({ quickConnect });
  const quickConnectConfig = {};
  switch (type) {
    case 'QUEUE':
      quickConnectConfig.type = quickConnect.QuickConnectConfig.QuickConnectType;
      quickConnectConfig.id = quickConnect.QuickConnectConfig.QueueConfig.QueueId;
      break;

    case 'USER':
      quickConnectConfig.type = quickConnect.QuickConnectConfig.QuickConnectType;
      quickConnectConfig.id = quickConnect.QuickConnectConfig.UserConfig.UserId;
      break;
    default:
  }
  console.log({ quickConnectConfig });
  return quickConnectConfig;
}

const clearCache = async (customerId) => {
  let redisClient;
  try {
    redisClient = await  rds.createRedisConnection(process.env.cacheURL, process.env.secretName);
    const decryptedCustomerId = rds.decrypt(customerId);
    if (redisClient) {
      await redisClient.del(decryptedCustomerId + "_QuickConnects");
      await redisClient.quit();
      console.log("Cache Cleared for Quick Connects");
    } else {
      console.log("Invalid cache url in clear cache. Url", process.env.cacheURL);
    }
  } catch (exc) {
    if (redisClient) {
      await redisClient.quit();
    }
    console.log("Exception to clear cache in describe Quick Connects ", exc);
  }
};