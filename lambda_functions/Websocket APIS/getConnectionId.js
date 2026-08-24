const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");

exports.handler = async (event, context, callback) => {
    console.log({ event });

    console.log("INVOKE LAMBDA");
    const domainName = process.env.DomainName;
    const stage = process.env.Stage;

    console.log({ domainName });
    const websocketClient = createWebsocketClient(domainName, stage);
    let connectionID = event.connectionId;
    console.log({ connectionID });
    try {

        let Send = await send(websocketClient, connectionID, JSON.stringify( {connectionID: connectionID } ));
        console.log({ Send });

        context.succeed({
            status: 200,
            message: "notification generated successfully"
        });


    }
    catch (err) {
        console.log({ err });
    }
};


async function send (client, connectionID, message){
    const postParams = {
        Data: Buffer.from(message),
        ConnectionId: connectionID
    };
    console.log({ postParams });
    const command = new PostToConnectionCommand(postParams);
    return await client.send(command);
};

const createWebsocketClient = (domainName, stage) => {
    const endpoint = `https://${domainName}/${stage}`;
    return new ApiGatewayManagementApiClient({
        endpoint
    });
};
