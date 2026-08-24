const { ListUsersCommand } = require("@aws-sdk/client-connect");
const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const {deleteExtraResources} = require("./deleteExtraResources");
const rds = require("rds");
const sqsClient = new SQSClient();

exports.listUsers = async (params, sqsDelay) => {
  try {
    const {connectInstanceId, connectClient, delay } = params;
    // Get user IDs for deleting extra users from DB
    let nextToken;
    const users = [];
    do {
      const connectParams = {
        InstanceId: connectInstanceId,
        NextToken: nextToken,
        MaxResults: 1000
      };
      const command = new ListUsersCommand(connectParams);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      users.push(...response.UserSummaryList);
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);
    if (users.length) {
      const userIds = users.map(obj => obj.Id);
      const sqsListAndDescribeUsersPromise = sqsDescribeUsers(params, userIds, sqsDelay);
      const deleteExtraResourcesPromise = deleteExtraResources(params, 'Users', 'UserId', userIds);
      await Promise.all([sqsListAndDescribeUsersPromise, deleteExtraResourcesPromise]);
      console.log('Users pushed in SQS for syncing. Total: ', userIds.length);
      return {total: userIds.length}
    } else {
      console.log("No users found in Amazon Connect");
      return { total: 0 };
    }
  } catch (error) {
    console.error("Exception while pushing user syncing request in SQS: ", error);
    throw error;
  }
};

const sqsDescribeUsers = async (params, userIds, sqsDelay) => {
  try {
    const { customerId, delay, syncStartedTime } = params;
    const batchSize = 10;
    const delayInSeconds = sqsDelay;
    for (let i = 0; i < userIds.length; i += batchSize) {
      const batch = userIds.slice(i, i + batchSize);
      const entries = batch.map((userId, index) => ({
        Id: `msg_${i + index}`,
        DelaySeconds: delayInSeconds, // User table using RoutingProfileID as foreign key, we need to add delay
        MessageBody: JSON.stringify({
          customerId: customerId,
          data: userId,
          delay,
          syncStartedTime
        }),
      }));

      const batchParams = {
        Entries: entries,
        QueueUrl: process.env.userSyncSqsUrl,
      };
      // Send the batch of messages
      const command = new SendMessageBatchCommand(batchParams);
      await sqsClient.send(command);
    }
    return true;
  }catch (exc){
    console.log("Exception to push Users List & Description request in SQS", exc);
    throw exc;
  }
}