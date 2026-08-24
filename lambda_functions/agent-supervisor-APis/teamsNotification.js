const { ApiGatewayManagementApiClient } = require("@aws-sdk/client-apigatewaymanagementapi");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const rds = require('rds');
const axios = require('rds/node_modules/axios/dist/node/axios.cjs');
const secretClient = new SecretsManagerClient();

const createWebSocketClient = (domainName, stage) => {
    const endpoint = `https://${domainName}/${stage}`;
    return new ApiGatewayManagementApiClient({
        endpoint
    });
};

const SendOmniTeams = async (event) => {
    // TODO implement
    let teamData = {};
    let UserId = event.queryStringParameters.userid;
    console.log("LAMBDA USERID", UserId)
    if (event.body) {
        let body = JSON.parse(event.body);
        if (body.value.length > 0) {
            teamData = {
                id: body.value[0].resourceData.id,
                activity: body.value[0].resourceData.activity,
                availability: body.value[0].resourceData.availability,
            }
        }
        const domainName = process.env.DOMAINNAME;
        const stage = process.env.STAGE;
        
        let result = await rds.getConnections(UserId,true);

         console.log({ result });

         let message={ data: { data: teamData }, action: "teamState" }
         const webSocketClient = createWebSocketClient(domainName, stage);

         if(result.length > 0){

         await rds.sendNotifications(webSocketClient, result, message)          
         }
    }
}
const SendMOE = async (event) => {
    // TODO implement
    try {
        let UserId = event.queryStringParameters.userid;
        const paramss = {
            SecretId: `omningage/${UserId}/phonebook`
        };
        console.log({ paramss })
        const command = new GetSecretValueCommand(paramss);
        const secretResp = await secretClient.send(command);
        console.log({ link: secretResp })
        if (secretResp?.SecretString) {
            const data = JSON.parse(secretResp.SecretString);
            const config = {
                method: "post",
                url: `${data?.ApiLink}`,
                headers: {
                    "Content-Type": "application/json",
                    "Accept-Encoding": "*"
                },
                data: JSON.stringify(event.body),
            };
            let res = await axios(config)
            console.log({ res })
        }

    } catch (error) {
        console.log({ message: "secret not found!", error , event });
    }
};

exports.handler = async (event) => {
    
    await SendOmniTeams(event);
    await SendMOE(event);
    let response
    if (event.queryStringParameters) {
        let validationToken = decodeURIComponent(event.queryStringParameters.validationToken)
        console.log("token:" + event.queryStringParameters.validationToken)

        response = {
            statusCode: 200,
            body: validationToken
        };

    }
    else {
        console.log("state change notification received..")
        console.log(event)

        // generate websocket notification....

        response = {
            statusCode: 200
        }

    };
    return response;
};
