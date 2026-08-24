const { Signer } = require("@aws-sdk/rds-signer");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const { SecretsManagerClient, UpdateSecretCommand } = require("@aws-sdk/client-secrets-manager");
const rds = require('rds');

exports.handler = async (event) => {
    const resp = await updateToken();
    console.log('Tokens updated successfully for all customers ', resp);
};
async function stsImplementation(secretDetails) {
    const stsClient = new STSClient();
    let signer;
    console.log("secretDetails: ", secretDetails);
    console.log("role arn: ", secretDetails.RoleArn);
    if (secretDetails.RoleArn) {
        let stsParams = {
            RoleArn: secretDetails.RoleArn, //"arn:aws:iam::196249922469:role/cross-account-role-for-UAT",
            DurationSeconds: 1200,
            RoleSessionName: "cross-account-lambda-session" // any string
        };
        const stsCommand = new AssumeRoleCommand(stsParams);
        const stsResults = await stsClient.send(stsCommand);
        signer = new Signer({
            credentials: {
                accessKeyId: stsResults.Credentials.AccessKeyId,
                secretAccessKey: stsResults.Credentials.SecretAccessKey,
                sessionToken: stsResults.Credentials.SessionToken,
            },
            region: secretDetails.Region, //'eu-west-2',
            username: secretDetails.User, //'testiam',
            hostname: secretDetails.Host, //'professional-services-rds.cahh8nljzspb.eu-west-2.rds.amazonaws.com',
            port: parseInt(secretDetails.Port) //3306
        });
        console.log("stsResults: ", stsResults);
        console.log("signer: ", signer);
        return { signer };
    }
    else {
        signer = new Signer({
            region: secretDetails.Region,
            username: secretDetails.User,
            hostname: secretDetails.Host,
            port: parseInt(secretDetails.Port)
        });
        console.log("else's signer: ", signer);
        return { signer };
    }

}

async function updateToken() {
    const secretName = process.env.secretName;
    try {
        let secretDetails = await rds.getSecret(secretName);
        console.log(secretDetails);
        secretDetails = JSON.parse(secretDetails);
        let { signer } = await stsImplementation(secretDetails);
        console.log("fetched signer from sts: ", signer);
        const token = await generateToken(signer);
        secretDetails.Token = token;
        await updateSecret(secretName, secretDetails);
        return true;
    }
    catch (e) {
        console.log({ e });
        return false;
    }
}
async function generateToken(signer) {

    const token = await signer.getAuthToken()
    console.log("TOKEN IS", token);
    return token;
}
async function updateSecret(secretName, secretString) {
    const client = new SecretsManagerClient();
    const params = {
        SecretString: JSON.stringify(secretString),
        SecretId: secretName
    };
    console.log(JSON.stringify(params));
    const command = new UpdateSecretCommand(params);
    const resp = await client.send(command);
    console.log("secret updated successfully", JSON.stringify(resp));
    return resp;
}