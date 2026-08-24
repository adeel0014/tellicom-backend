const { CognitoIdentityProviderClient, ForgotPasswordCommand } = require("@aws-sdk/client-cognito-identity-provider");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
    console.log({
        event
    });
    try {
        let stsParams = {
            RoleArn: process.env.myCustRole,
            DurationSeconds: 1200,
            RoleSessionName: "cross-account-lambda-session" // any string    
        };
        const stsCommand = new AssumeRoleCommand(stsParams);
        const stsResults = await stsClient.send(stsCommand);
        const cognitoClient = new CognitoIdentityProviderClient({
            region: process.env.cognito_region,
            credentials: {
                accessKeyId: stsResults.Credentials.AccessKeyId,
                secretAccessKey: stsResults.Credentials.SecretAccessKey,
                sessionToken: stsResults.Credentials.SessionToken
            }
        });

        const params = {
            ClientId: event.body.clientId,
            Username: event.body.username,
        };
        const command = new ForgotPasswordCommand(params);
        const forgotPass = await cognitoClient.send(command);
        console.log({
            forgotPass
        });
    }
    catch (error) {
        callback(null, {
            statusCode: error.statusCode,
            message: error.code
        })
    }
    finally {
        callback(null, {
            statusCode: 200,
            message: "Confirmation code sent successfully"
        })
    }
};