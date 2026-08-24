const rds = require('rds');

exports.handler = async (event, context, callback) => {

  const agentId = event["agentId"];
  const threadId = event["threadId"];

  try {
    await publishMessageToAppSync(agentId, threadId);
  }
  catch (err) {
    console.log("Error creating email notification:", { err, agentId, threadId })
    context.fail(JSON.stringify({
      status: 501,
      message: "internal server error",
      body: err
    }))
  }
};

const publishMessageToAppSync = async (agentId, threadId) => {
  try {
    // Validate required parameters
    if (!agentId || !threadId) {
      console.warn('Missing required parameters for Email notification:', { agentId, threadId });
      return;
    }

    const appSyncUrl = process.env.appSyncUrl;
    const region = process.env.region;

    if (!appSyncUrl || !region) {
      console.warn('AppSync URL or region not configured, skipping AppSync notification');
      return;
    }

    // Prepare the mutation data for AppSync
    // Note: Subscription filtering is handled automatically by AppSync based on the agentId
    const mutationData = {
      mutation: 'emailNotification',
      variables: {
        input: {
          notificationId: `${agentId}_${Number(threadId)}`,
          threadId: Number(threadId)
        }
      }
    };
    await rds.publishToAppSync(mutationData, appSyncUrl, region);
    console.log('Email Notification published to AppSync successfully');
  } catch (error) {
    console.error('Error publishing Email Notification to AppSync:', error);
    throw error;
  }
};