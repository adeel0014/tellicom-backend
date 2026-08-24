const { ConnectClient, StartChatContactCommand } = require("@aws-sdk/client-connect");
const client = new ConnectClient();

exports.handler = async (event, context, callback) => {
    try {
        console.log("Event Body:", event.body);
        const body = JSON.parse(event.body);
        const startChatResult = await startChatContact(body);
        callback(null, buildSuccessResponse(startChatResult));
    } catch (error) {
        console.log("Error while initiation Chat Contact:", { error, event });
        callback(null, buildFailureResponse(error));
    }
};

const startChatContact = async (body) => {
    const contactFlowId = body?.ContactFlowId ?? process.env.CONTACT_FLOW_ID;
    const instanceId = body?.InstanceId ?? process.env.INSTANCE_ID;
    let customerFullName = null;
    if(body?.Attributes?.firstName || body?.Attributes?.lastName){
        customerFullName = `${body?.Attributes?.firstName} ${body?.Attributes?.lastName}`;
    }
    const startChatParams = {
        InstanceId: instanceId,
        ContactFlowId: contactFlowId,
        Attributes: {
            customerName: body?.Attributes?.customerName || "",
            channel: "WEB",
            firstName: body?.Attributes?.firstName || "",
            lastName: body?.Attributes?.lastName || "",
            Phone: body?.Attributes?.Phone || "",
            Email: body?.Attributes?.Email || "",
            Src: body?.Attributes?.Message || "",
            LastBrowsedURL: body?.Attributes?.LastBrowsedURL || "",
            customerId: body?.Attributes?.customerId || "",
            username: body?.Username || "",
            message: body?.Attributes?.Message || ""
        },
        ParticipantDetails: {
            DisplayName: body?.ParticipantDetails?.DisplayName || customerFullName || body?.Attributes?.customerId
        },
        SupportedMessagingContentTypes: ["text/plain", "text/markdown"],
        // Enable rich messaging: https://docs.aws.amazon.com/connect/latest/adminguide/enable-text-formatting-chat.html
        ...(!!body["SupportedMessagingContentTypes"] && { "SupportedMessagingContentTypes": body["SupportedMessagingContentTypes"] }),
        // Set optional chat duration: https://docs.aws.amazon.com/connect/latest/APIReference/API_StartChatContact.html#connect-StartChatContact-request-ChatDurationInMinutes
        ...(!!body["ChatDurationInMinutes"] && { "ChatDurationInMinutes": body["ChatDurationInMinutes"] })
    };
    const persistentChatEnabled = body?.PersistentChat?.RehydrationType && body?.PersistentChat?.SourceContactId;
    if (persistentChatEnabled) {
        startChatParams.PersistentChat = {
            RehydrationType: body.PersistentChat.RehydrationType,
            SourceContactId: body.PersistentChat.SourceContactId
        }
    }
    const command = new StartChatContactCommand(startChatParams);
    return await client.send(command);
};

const buildSuccessResponse = (result) => {
    const response = {
        statusCode: 200,
        headers: {
            "Access-Control-Allow-Origin": "*",
            'Content-Type': 'application/json',
            'Access-Control-Allow-Credentials': true,
            'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token'
        },
        body: JSON.stringify({
            data: { startChatResult: result }
        })
    };
    return response;
};

const buildFailureResponse = (error) => {
    const response = {
        statusCode: error?.statusCode || 500,
        headers: {
            "Access-Control-Allow-Origin": "*",
            'Content-Type': 'application/json',
            'Access-Control-Allow-Credentials': true,
            'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token'
        },
        body: JSON.stringify({
            data: { Error: error }
        })
    };
    return response;
};