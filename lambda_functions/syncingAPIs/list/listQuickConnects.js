const { ListQuickConnectsCommand } = require("@aws-sdk/client-connect"); // CommonJS import
const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const rds = require("rds");
const { deleteExtraResources } = require("./deleteExtraResources");
const sqsClient = new SQSClient();

exports.listQuickConnects = async (params) => {
  try {
    const { connectInstanceId, connectClient, delay } = params;
    let nextToken;
    const quickConnectIds = [];
    do {
      const connectParams = {
        InstanceId: connectInstanceId,
        NextToken: nextToken,
        MaxResults: 250
      };
      const command = new ListQuickConnectsCommand(connectParams);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      quickConnectIds.push(...response.QuickConnectSummaryList.map(obj => obj.Id));
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);
    if (quickConnectIds.length) {
      const sqsListAndDescribeQuickConnectPromise = sqsDescribeQuickConnect(params, quickConnectIds);
      const deleteExtraResourcesPromise = deleteExtraResources(params, "QuickConnect", "QuickConnectId", quickConnectIds, false);
      await Promise.all([sqsListAndDescribeQuickConnectPromise, deleteExtraResourcesPromise]);
      console.log("Quick connects pushed in SQS for syncing. Total: ", quickConnectIds.length);
      return { total: quickConnectIds.length };
    } else {
      console.log("No Quick connect found in Amazon Connect");
      return { total: 0 };
    }
  } catch (error) {
    console.error("Exception while pushing Quick connect syncing request in SQS: ", error);
    throw error;
  }
};


const sqsDescribeQuickConnect = async (params, quickConnectIds) => {
  try {
    const { customerId, delay, syncStartedTime } = params;
    const batchSize = 10;

    for (let i = 0; i < quickConnectIds.length; i += batchSize) {
      const batch = quickConnectIds.slice(i, i + batchSize);
      const entries = batch.map((quickConnectId, index) => ({
        Id: `msg_${i + index}`,
        MessageBody: JSON.stringify({
          customerId: customerId,
          data: quickConnectId,
          delay,
          syncStartedTime
        })
      }));

      const batchParams = {
        Entries: entries,
        QueueUrl: process.env.quickConnectSyncSqsUrl
      };
      // Send the batch of messages
      const command = new SendMessageBatchCommand(batchParams);
      await sqsClient.send(command);
    }
    return true;
  } catch (exc) {
    console.log("Exception to push Quick Connect request in SQS", exc);
    throw exc;
  }
};