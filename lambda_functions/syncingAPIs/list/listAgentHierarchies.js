const { ListUserHierarchyGroupsCommand } = require("@aws-sdk/client-connect");
const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const rds = require("rds");
const { deleteExtraResources } = require("./deleteExtraResources");
const sqsClient = new SQSClient();

exports.listAgentHierarchies = async (params) => {
  const hierarchies = [];

  try {
    const { connectClient, connectInstanceId, delay } = params;
    let nextToken;

    do {
      const params = {
        InstanceId: connectInstanceId,
        NextToken: nextToken,
        MaxResults: 250
      };

      const command = new ListUserHierarchyGroupsCommand(params);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      hierarchies.push(...response.UserHierarchyGroupSummaryList);
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);
    if (hierarchies.length) {
      const hierarchyIds = hierarchies.map(obj => obj.Id);
      const sqsDescribeAgentHierarchiesPromise = sqsDescribeAgentHierarchies(params, hierarchies);
      const deleteExtraResourcesPromise = deleteExtraResources(params, 'Hierarchy_Group', 'HierarchyId', hierarchyIds);
      await Promise.all([sqsDescribeAgentHierarchiesPromise, deleteExtraResourcesPromise]);
      console.log(`Total Hierarchy Groups: ${hierarchies.length} pushed for syncing`);
      return { total: hierarchies.length };
    } else {
      console.log("No  Hierarchy Groups found in Amazon Connect");
      return { total: 0 };
    }
  } catch (error) {
    console.error("Exception while fetching Hierarchy Groups from Amazon Connect: ", error);
    throw error;
  }
};

const sqsDescribeAgentHierarchies = async (params, hierarchies) => {
  try {
    const { customerId, delay, syncStartedTime } = params;
    const batchSize = 10;

    for (let i = 0; i < hierarchies.length; i += batchSize) {
      const batch = hierarchies.slice(i, i + batchSize);
      const entries = batch.map((hierarchy, index) => ({
        Id: `msg_${i + index}`,
        MessageBody: JSON.stringify({
          customerId: customerId,
          data: hierarchy,
          delay,
          syncStartedTime
        }),
      }));

      const batchParams = {
        Entries: entries,
        QueueUrl: process.env.hierarchySyncSqsUrl,
      };

      // Send the batch of messages
      const command = new SendMessageBatchCommand(batchParams);
      await sqsClient.send(command);
    }
    return true;
  } catch (exc) {
    console.log("Exception to push Hierarchy Groups Description request in SQS", exc);
    throw exc;
  }
};