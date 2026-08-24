const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
exports.handler = async (event, context, callback) => {
    console.log('Events:', event);

    let connectionId = event?.requestContext?.connectionId;

    try {
        if (connectionId) {
            let payload = {
                connectionId: connectionId
            }
            let params = {
                FunctionName: process.env.FunctionName,
                InvocationType: "Event",
                Payload: Buffer.from(JSON.stringify(payload))
            };
            console.log({ params })
            const command = new InvokeCommand(params);
            let callingFunction = await lambda.send(command);
            console.log({callingFunction});

            return {
                statusCode: 200,
                body: JSON.stringify({ status: "success" })
            };

        }
    }
    catch (err) {
        let errorMsg = 'An error occurred while inserting connection data into the Database!';

        console.log("error:", err);
        return {
            statusCode: 501,
            message: errorMsg,
            body: JSON.stringify(err)
        };
    }
};
