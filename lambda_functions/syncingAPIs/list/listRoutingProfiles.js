const { ListRoutingProfilesCommand } = require("@aws-sdk/client-connect");
const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const rds = require("rds");
const { deleteExtraResources } = require("./deleteExtraResources");

const sqsClient = new SQSClient();
exports.listRoutingProfiles = async (params) => {
  const routingProfiles = [];

  try {
    const { connectClient, connectInstanceId, delay } = params;
    let nextToken;

    do {
      const params = {
        InstanceId: connectInstanceId,
        NextToken: nextToken,
        MaxResults: 250
      };

      const command = new ListRoutingProfilesCommand(params);
      const response = await connectClient.send(command);

      nextToken = response.NextToken;
      routingProfiles.push(...response.RoutingProfileSummaryList);
      if (nextToken) {
        await rds.sleep(delay);
      }
    } while (nextToken);
    if (routingProfiles.length) {
      const routingProfileIds = routingProfiles.map(obj => obj.Id);
      const sqsDescribeRoutingProfilePromise = sqsDescribeRoutingProfile(params, routingProfiles);
      const deleteExtraResourcesPromise = deleteExtraResources(params, "Routing_Profile", "RoutingProfileId", routingProfileIds);
      await Promise.all([sqsDescribeRoutingProfilePromise, deleteExtraResourcesPromise]);

      console.log(`Total Routing Profiles: ${routingProfiles.length} pushed for syncing`);
      return { total: routingProfiles.length, routingProfiles };
    } else {
      console.log("No routing profiles found in Amazon Connect");
      return { total: 0 };
    }
  } catch (error) {
    // Log and rethrow any exceptions
    console.error("Exception while fetching Routing Profiles from Amazon Connect: ", error);
    throw error;
  }
};

const sqsDescribeRoutingProfile = async (params, routingProfiles) => {
  try {
    const { customerId, delay, syncStartedTime } = params;
    const batchSize = 10;

    for (let i = 0; i < routingProfiles.length; i += batchSize) {
      const batch = routingProfiles.slice(i, i + batchSize);
      const entries = batch.map((routingProfile, index) => ({
        Id: `msg_${i + index}`,
        MessageBody: JSON.stringify({
          customerId: customerId,
          data: routingProfile,
          delay,
          syncStartedTime
        })
      }));

      const batchParams = {
        Entries: entries,
        QueueUrl: process.env.routingProfileSyncSqsUrl
      };
      // Send the batch of messages
      const command = new SendMessageBatchCommand(batchParams);
      await sqsClient.send(command);
    }
    return true;
  } catch (exc) {
    console.log("Exception to push Routing Profile Description request in SQS", exc);
    throw exc;
  }
};