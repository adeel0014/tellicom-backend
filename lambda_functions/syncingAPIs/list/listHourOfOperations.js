const { ListHoursOfOperationsCommand } = require("@aws-sdk/client-connect");
const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const { deleteExtraResources } = require("./deleteExtraResources");
const rds = require("rds");
const sqsClient = new SQSClient();

exports.listHoursOfOperations = async (params) => {
  try {
    const { connectClient, connectInstanceId, delay } = params;

    const hoursOfOperations = [];
    let nextToken;
    do {
      const connectParams = {
        InstanceId: connectInstanceId,
        NextToken: nextToken,
        MaxResults: 250
      };

      const command = new ListHoursOfOperationsCommand(connectParams);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      hoursOfOperations.push(...response.HoursOfOperationSummaryList);
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);

    if (hoursOfOperations.length) {
      const hoursOfOperationIds = hoursOfOperations.map(obj => obj.Id);
      const sqsDescribeHoursOfOperationsPromise = sqsDescribeHoursOfOperations(params, hoursOfOperations);
      const deleteExtraResourcesPromise = deleteExtraResources(params, "Hours_Of_Operation", "Id", hoursOfOperationIds, false);
      await Promise.all([sqsDescribeHoursOfOperationsPromise, deleteExtraResourcesPromise]);
      console.log(`Total Hours of Operations pushed for syncing. Total:`, hoursOfOperationIds.length);
    } else {
      console.log(`Hours of Operations not found in amazon connect`);
    }
    return { total: hoursOfOperations.length };
  } catch (error) {
    console.error("Exception while fetching Hours of Operation from Amazon Connect: ", error);
    throw error;
  }
};

const sqsDescribeHoursOfOperations = async (params, hoursOfOperations) => {
  try {
    const { customerId, delay, syncStartedTime } = params;
    const batchSize = 10;

    for (let i = 0; i < hoursOfOperations.length; i += batchSize) {
      const batch = hoursOfOperations.slice(i, i + batchSize);
      const entries = batch.map((hoursOfOperation, index) => ({
        Id: `msg_${i + index}`,
        MessageBody: JSON.stringify({
          customerId: customerId,
          data: hoursOfOperation,
          delay,
          syncStartedTime
        }),
      }));

      const batchParams = {
        Entries: entries,
        QueueUrl: process.env.hoursOfOperationsSyncSqsUrl,
      };
      // Send the batch of messages
      const command = new SendMessageBatchCommand(batchParams);
      await sqsClient.send(command);
    }
    return true;
  } catch (exc) {
    console.log("Exception to push Hours of operation Description request in SQS", exc);
    throw exc;
  }
};