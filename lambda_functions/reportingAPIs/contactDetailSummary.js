const rds = require("rds");
exports.handler = async (event, context, callback) => {
    console.log("Events:", event);

    const UserId = event.headers.userid || event.headers.Userid;
    let source = event.headers.source;
    console.log("source: ", source);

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
    console.log("callType: ", callType);
    let channel = event['channel'];

    channel = channel == '' ? null : channel.map(type => type.toUpperCase()).toString();
    let agentIds = event['agentIds'];
    agentIds = !agentIds || agentIds == '' ? null : agentIds.toString();
    console.log("agentIds: ", agentIds);

    let queueId = event['queues'];
    queueId = !queueId ? null : queueId.toString();
    console.log("queueIds: ", queueId);

    let conDB = await rds.createConnectionwithDB(UserId, true, source);
    let response = rds.response;
    try {
        /* code */
        let callingStoredPrcedure = `CALL CONTACT_DETAILS_SUMMARY(?,?,?,?,?,?)`;
        let field = [startDateTime, endDateTime, channel, callType, agentIds, queueId];
        let fetchContactDetail = await rds.getRecordFromRDS(conDB, callingStoredPrcedure, field);
        console.log("fetchContactDetail: ", fetchContactDetail);
        if (fetchContactDetail[0].length > 0) {
            console.log("response: ", response);
            response.statusCode = 200;
            response.body = JSON.stringify(fetchContactDetail[0]);

        }
        else {
            response.statusCode = 404;
            response.body = JSON.stringify({ message: "Data is not retrieved" });
        }
    }
    catch (error) {
        console.log("ERROR IN CATCH", JSON.stringify(error));
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }

};
