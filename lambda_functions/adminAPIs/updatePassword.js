
const { CognitoIdentityProviderClient, ConfirmForgotPasswordCommand } = require("@aws-sdk/client-cognito-identity-provider");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const stsClient = new STSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log({event});
    const data = JSON.parse(event.body);
    const response = rds.response;
    try {
        let client;
        let stsParams = {
            RoleArn: process.env.myCustRole,
            DurationSeconds: 1200,
            RoleSessionName: "cross-account-lambda-session" // any string
        };
        let stsCommand = new AssumeRoleCommand(stsParams);
        const stsResp = await stsClient.send(stsCommand);
        client = new CognitoIdentityProviderClient({
            region: process.env.cognito_region,
            credentials: {
                accessKeyId: stsResp.Credentials.AccessKeyId,
                secretAccessKey: stsResp.Credentials.SecretAccessKey,
                sessionToken: stsResp.Credentials.SessionToken,
            }
        })


        const params = {
            ClientId: data.clientId,
            ConfirmationCode: data.code,
            Password: data.password,
            Username: data.username,
        };
        const command = new ConfirmForgotPasswordCommand(params);
        const apiResponse = await client.send(command);
        console.log({ apiResponse });
        response.statusCode = 200;
        response.body = JSON.stringify({message:"Password updated successfully"});
        callback(null, response);
    }
    catch (error) {
        console.log("In catch",error);
        response.statusCode = error.$metadata?.httpStatusCode ? error.$metadata.httpStatusCode : 500;
        response.body = JSON.stringify({message: error.message || "Internal Server Error"});
        callback(null, response);
    }
};