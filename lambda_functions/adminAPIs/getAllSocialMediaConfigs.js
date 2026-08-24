const { SecretsManagerClient, ListSecretsCommand, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
const rds = require('rds');

exports.handler = async (event, context, callback) => {
  const userId = event.headers.userid || event.headers.Userid;
  let response = rds.response;

  try {
    const client = await getSecretManagerClient(userId);

    // Step 1: List all secrets with pagination
    let allSecrets = [];
    let nextToken;
    do {
      const listSecretsCommand = new ListSecretsCommand({ NextToken: nextToken });
      const listSecretsResponse = await client.send(listSecretsCommand);
      allSecrets = allSecrets.concat(listSecretsResponse.SecretList);
      nextToken = listSecretsResponse.NextToken;
    } while (nextToken);

    // Step 2: Filter secrets by keyword
    const filteredSecrets = allSecrets.filter(secret => secret.Name.includes('socialmedia'));
    

    // Step 3: Get secret values for filtered secrets
    const secretValues = await Promise.all(filteredSecrets.map(async (secret) => {
      const getSecretValueCommand = new GetSecretValueCommand({ SecretId: secret.Name });
      const getSecretValueResponse = await client.send(getSecretValueCommand);
      return {
        Name: secret.Name,
        Value: getSecretValueResponse.SecretString
      };
    }));

    response.statusCode = 200;
    response.body = JSON.stringify(secretValues);
    callback(null, response);
  } catch (error) {
    console.error('Error in getting secrets:', {error, event});
    response.statusCode = 400;
    response.body = JSON.stringify({ message: 'Failed to retrieve secrets', error: error.message });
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
    throw new Error("Error while creating Secret Manager client: " + error.message);
  }
}
