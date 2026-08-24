const { ListQueuesCommand } = require("@aws-sdk/client-connect");
const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const {deleteExtraResources} = require("./deleteExtraResources");
const rds = require("rds");
const sqsClient = new SQSClient();

exports.listQueues = async (params) => {
  const queues = [];

  try {
    const { connectClient, connectInstanceId, delay } = params;
    let nextToken;

    do {
      const params = {
        InstanceId: connectInstanceId,
        QueueTypes: ["STANDARD"],
        NextToken: nextToken,
        MaxResults: 250
      };

      const command = new ListQueuesCommand(params);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      queues.push(...response.QueueSummaryList);
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);
    if (queues.length) {
      const queueIds = queues.map(obj => obj.Id);
      const sqsDescribeQueuePromise = sqsDescribeQueue(params, queues);
      const deleteExtraResourcesPromise = deleteExtraResources(params, 'Queue_Detail', 'QueueId', queueIds);
      await Promise.all([sqsDescribeQueuePromise, deleteExtraResourcesPromise]);
      console.log(`Total Queues: ${queues.length} pushed for syncing`);
      return { total: queues.length};
    } else {
      console.log("No queues found in Amazon Connect");
      return { total: 0};
    }
  } catch (error) {
    console.error("Exception while fetching Queues from Amazon Connect: ", error);
    throw error;
  }
};

const sqsDescribeQueue = async (params, queues) => {
  try {
    const { customerId, delay, syncStartedTime } = params;
    const batchSize = 10;

    for (let i = 0; i < queues.length; i += batchSize) {
      const batch = queues.slice(i, i + batchSize);
      const entries = batch.map((queue, index) => ({
        Id: `msg_${i + index}`,
        MessageBody: JSON.stringify({
          customerId: customerId,
          data: queue,
          delay,
          syncStartedTime
        }),
      }));

      const batchParams = {
        Entries: entries,
        QueueUrl: process.env.queueSyncSqsUrl,
      };
      // Send the batch of messages
      const command = new SendMessageBatchCommand(batchParams);
      await sqsClient.send(command);
    }
    return true;
  } catch (exc) {
    console.log("Exception to push Queue Description request in SQS", exc);
    throw exc;
  }
};
