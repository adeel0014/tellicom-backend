const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const rds = require('rds');

const createWebSocketClient = (domainName, stage) => {
    const endpoint = `https://${domainName}/${stage}`;

    return new ApiGatewayManagementApiClient({
        endpoint
    });
};

const send = async (client, connectionID, message) => {
  const postParams = {
    Data: Buffer.from(message),
    ConnectionId: connectionID
  };
  const command = new PostToConnectionCommand(postParams);
  return await client.send(command);
};

exports.handler = async(event, context, callback) => {
  console.log("Event ", event);

  /////////////////////////////////////////////////////////////////////////////
  event = event.body;
  let UserId = event.userid;
  let agentId = event['agentId'];
  let status = event['status'];
  const domainName = process.env.DOMAINNAME;
  const stage = process.env.STAGE;
  let conDB = await rds.createConnectionwithDB(UserId, true)
  let getId = `Select ConnectionId from Socket_Connections where AgentId = ?`
  try {
    let result = await rds.getRecordFromRDS(conDB, getId, [agentId])
    console.log("RESULT", result);
    console.log("INVOKE LAMBDA");
    console.log("status is", status)
    const webSocketClient = createWebSocketClient(domainName, stage);
    let Send = await send(webSocketClient, result[0].ConnectionId, JSON.stringify({ data: { "AgentName":agentId, status }, action: "changeState" }));
    console.log({Send});
    context.succeed({
      status:200,
      message: "state change successfully"
    })
  }
  catch (err) {
    context.fail(JSON.stringify({
      status: 501,
      message: "internal server error",
      body: err
    }))
  }
  finally {
    await rds.endConnection(conDB);
  }


};
