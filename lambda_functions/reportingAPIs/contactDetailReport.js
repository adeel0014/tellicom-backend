const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {

    console.log("Events:", event);
    const UserId = event.headers.userid || event.headers.Userid;
    let source = event.headers.source;
    event = JSON.parse(event.body);
    let startDateTime = event["startDateTime"] ? event["startDateTime"] : null;
    let endDateTime = event["endDateTime"] ? event["endDateTime"] : null;
    let callType = event['callType'];
    if (callType.indexOf('Transfer') !== -1) {
        callType.push('QUEUE_TRANSFER');
    }
    if (callType.includes("Inbound")) {
        callType.push('WEBRTC_API');
    }
    if(callType.includes("Outbound")) {
        callType.push('AGENT_REPLY');
    }
    callType = callType == '' ? null : callType.map(type => type.toUpperCase()).toString();
    let channel = event['channel'];
    channel = channel == '' ? null : channel.map(type => type.toUpperCase()).toString();
    let agentIds = event['agentIds'];
    agentIds = !agentIds || agentIds == '' ? null : agentIds.toString();
    let queueId = event['queues'];
    queueId = !queueId ? null : queueId.toString();
    let offset = event["offset"];
    let limit = event["limit"];
    let response = rds.response;

    try {
        if (event["downloadBit"] && event["downloadBit"] === true) {
            let body = {
                startDateTime: startDateTime,
                endDateTime: endDateTime,
                channel: channel,
                callType: callType,
                agentIds: agentIds,
                queueId: queueId,
                limit: limit,
                offset: offset,
                UserId: UserId,
                source: source,
                connectionId: event["connectionId"],
                timeZoneOffset: event["timeZoneOffset"],
                dateFormat : event["dateFormat"]
            }
            const params = {
                FunctionName: process.env.DownloadContactDetail,
                InvocationType: 'Event',
                Payload: Buffer.from(JSON.stringify(body))
            };
            const command = new InvokeCommand(params);
            await lambda.send(command);

            console.log("download bit true");
            response.statusCode = 200;
            response.body = JSON.stringify({ status: 200, message: "Download started" });
            callback(null, response);


        }

        else {
            const dataObj = {startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset, source, callback};
            let Contacts = await fetchingDataFromDb(UserId, response, dataObj)
            console.log({ Contacts });

            response.statusCode = 200;
            response.body = JSON.stringify(Contacts);
            callback(null, response);

        }
    }
    catch (error) {
        console.log("ERROR IN CATCH", JSON.stringify(error));
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};

/* Fetching data from db with download payload*/
async function fetchingDataFromDb(UserId, response, dataObj) {
    const {startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset, source, callback} = dataObj;
    console.log("in download function");
    try {
        let ContactAddress;
        let Contacts = [];
        /* Fetching Data from DB */
        let connectionWithDb = await rds.createConnectionwithDB(UserId, true, source);
        let callingStoredPrcedure = `CALL CONTACT_DETAILS(?,?,?,?,?,?,?,?)`;
        let field = [startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset];
        let fetchContactDetail = await rds.getRecordFromRDS(connectionWithDb, callingStoredPrcedure, field);
        await rds.endConnection(connectionWithDb);
        console.log("fetchContactDetail: ", fetchContactDetail);
        for (const item of fetchContactDetail[0]) {
            if (item.Channel == 'FACEBOOK') {
                ContactAddress = item.DNIS
            }
            else {
                ContactAddress = item.ContactAddress
            }
            Contacts.push({
                ContactId: item.ContactId,
                StartTime: item.InitiationTimestamp,
                Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
                InitiationMethod: item.InitiationMethod,
                CallingNumber: ContactAddress,
                Agent: item.FirstName + " " + item.LastName,
                Queue: item.QueueName,
                TalkTime: item.AgentInteractionDuration,
                Channel: item.Channel,
                HoldTime: item.CustomerHoldDuration,
                CalledNumber: item.DNIS,
                // Feedback: item.Score,
                Notes: item.ContactNotes == "" ? null : item.ContactNotes,
                Wrapup: item.WrapUpData != null ? item.WrapUpData.split(",") : null,
                Tag: item.ContactTags != null ? item.ContactTags.split(",") : null,
            });
        }
        return Contacts;
    }
    catch (err) {
        console.log({ err })
        response.statusCode = err.statusCode ? err.statusCode : 500;
        response.body = JSON.stringify(err);
        console.log({ response });
        callback(null, response);
    }
}

