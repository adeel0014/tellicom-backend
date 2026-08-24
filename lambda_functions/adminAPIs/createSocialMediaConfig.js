const rds = require('rds');
const { SecretsManagerClient, CreateSecretCommand, UpdateSecretCommand, RestoreSecretCommand } = require("@aws-sdk/client-secrets-manager");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

exports.handler = async (event, context, callback) => {
  console.log({ event });
  let response = rds.response;
  const body = JSON.parse(event.body);
  const { channel, data, EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = body;
  const UserId = event.headers.userid || event.headers.Userid;
  
  try {
    const client = await getSecretManagerClient(UserId);
    
    let id;
    switch (channel) {
      case 'whatsapp':
        id = data?.WA_PHONE_NUMBER_ID;
        break;
      case 'facebook':
        id = data?.PAGE_ID;
        break;
      case 'twitter':
        id = data?.X_USER_ID;
        break;
      default:
        throw new Error("Unsupported channel");
    }

    const secretName = `omningage/socialmedia/${channel}/${id}`;
    try {
      const command = new CreateSecretCommand({
        Name: secretName,
        SecretString: JSON.stringify(data)
      });
      const createResponse = await client.send(command);
      console.log({ createResponse });

      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || secretName, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Created Social Media Config" });

      response.statusCode = 200;
      response.body = JSON.stringify({ message: 'Secret created successfully' });
      callback(null, response);
    } catch (error) {
      if (error.name === 'ResourceExistsException' || error.name === 'InvalidRequestException') {
        console.log("Secret exists or is scheduled for deletion, restoring and updating...");
        await restoreAndUpdateSecret(client, secretName, data);

        await sendAuditEventToSQS({ userid: UserId, name: ConfigName || secretName, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Restored and Updated Social Media Config" });

        response.statusCode = 200;
        response.body = JSON.stringify({ message: 'Secret restored and updated successfully' });
        callback(null, response);
      } else {
        throw error;
      }
    }
  } catch (error) {
    console.error("Error handling request:", error);
    response.statusCode = 400;
    response.body = JSON.stringify({ message: 'Failed to handle request', error: error.message });
    callback(null, response);
  }
};

async function getSecretManagerClient(userId) {
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({ stsResponse });

    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      return new SecretsManagerClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      return new SecretsManagerClient({ region: stsResponse?.Region });
    }
  } catch (error) {
    console.error("Error while creating Secret Manager client!", error);
    throw error;
  }
}

async function restoreAndUpdateSecret(client, secretName, data) {
  try {
    const restoreCommand = new RestoreSecretCommand({ SecretId: secretName });
    await client.send(restoreCommand);
    console.log(`Secret ${secretName} restored`);

    const updateCommand = new UpdateSecretCommand({
      SecretId: secretName,
      SecretString: JSON.stringify(data),
    });
    const updateResponse = await client.send(updateCommand);
    console.log({ updateResponse });
  } catch (error) {
    console.error("Error restoring and updating secret:", error);
    throw error;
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
      Reason: data.Reason || "Created Social Media Config"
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
      console.log("Audit log sent to SQS for Create");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
