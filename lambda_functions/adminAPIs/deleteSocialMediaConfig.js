const { SecretsManagerClient, DeleteSecretCommand } = require('@aws-sdk/client-secrets-manager');
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require('rds');

exports.handler = async (event, context, callback) => {
  console.log({ event });
  let response = rds.response;
  const { channel, id } = event.pathParameters;
  const rawBody = event.body || {};
  const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = body;
  const userId = event.headers.userid || event.headers.Userid;

  try {
    const client = await getSecretManagerClient(userId);

    const command = new DeleteSecretCommand({
      SecretId: `omningage/socialmedia/${channel}/${id}`,
      ForceDeleteWithoutRecovery: true
    });
    await client.send(command);

    await sendAuditEventToSQS({ userid: userId, name: ConfigName || `${channel}/${id}`, createdBy: CreatedBy || userId, EventType, Module, SubModule, Reason: Reason || "Deleted Social Media Config" });

    response.statusCode = 200;
    response.body = JSON.stringify({ message: 'Secret deleted successfully' });
    callback(null, response);
  } catch (error) {
    response.statusCode = 400;
    response.body = JSON.stringify({ message: 'Failed to delete secret', error: error.message });
    callback(null, response);
  }
};

async function getSecretManagerClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({ stsResponse });

    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      client = new SecretsManagerClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
      console.log({ client });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new SecretsManagerClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while creating Secret Manager client!", error);
  }
}


const sendAuditEventToSQS = async (data) => {
  if (data.EventType && data.Module) {
    const auditMessage = {
      UserId: data.userid,
      DateCreated: new Date().toISOString(),
      Name: data.name,
      CreatedBy: data.createdBy,
      EventType: data.EventType,
      Module: data.Module,
      SubModule: data.SubModule,
      Reason: data.Reason || "Deleted Social Media Config"
    };
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${data.Module}_${data.SubModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS for Delete");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
