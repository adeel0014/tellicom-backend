const rds = require("rds");

exports.handler = async (event, context, callback) => {
    const USER_ID = event.headers.userid;
    const SOURCE = event.headers.source;
    event = JSON.parse(event.body);
    console.log("event",event);
    const startDate = event.starttime?event.starttime:null;
    const endDate = event.endtime?event.endtime:null;
    const channels = event.channels?event.channels:null;
    const gracePeriod = event.grace_period?event.grace_period:null;
    console.log("channels", channels);
    let queues = event.queues?event.queues:null;
    console.log("queues", queues);
    
    queues = queues.map(queue => queue.QueueId);
    
    let response = rds.response;
    let conDB;

    try {
        conDB = await rds.createConnectionwithDB(USER_ID, true, SOURCE);
        console.log("database connection created");

        let result = await getQueueMetricSummary(startDate,endDate,channels,queues, gracePeriod,conDB);
        console.log("result",result);
        console.log("Ending database connection");
        await rds.endConnection(conDB);
        console.log("database connection ended");        
        
        result = mapQueues(result, event.queues);

        response.statusCode = 200;
        response.body = JSON.stringify(result);
        callback(null,response);

    } catch (error) {
        console.log(error);
        console.log("ERROR IN CATCH", JSON.stringify(error));
        response.statusCode = 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};

async function getQueueMetricSummary(startDate,endDate,channel,queues, gracePeriod,conDB){
    let query = `SELECT 
    QueueId, 
    COUNT(ContactId) AS Offered, 
    COUNT(IF(InitiationMethod IN ('INBOUND', 'TRANSFER', 'WEBRTC_API'), 1, NULL)) AS Inbound,
    COUNT(IF(InitiationMethod = 'OUTBOUND', 1, NULL)) AS Outbound,
    COUNT(IF(ConnectedToAgentTimestamp IS NOT NULL, 1, NULL)) AS Handled,
    COUNT(IF(InitiationMethod IN ('INBOUND', 'TRANSFER', 'QUEUE_TRANSFER', 'WEBRTC_API') 
             AND QueueDuration BETWEEN 0 AND ? 
             AND ConnectedToAgentTimestamp IS NULL, 1, NULL)) AS ShortContacts,
    COUNT(IF(InitiationMethod IN ('INBOUND', 'TRANSFER', 'QUEUE_TRANSFER', 'WEBRTC_API') 
             AND DisconnectReason = 'CUSTOMER_DISCONNECT' 
             AND ConnectedToAgentTimestamp IS NULL, 1, NULL)) AS Abandoned,
    COUNT(IF(InitiationMethod = 'OUTBOUND' AND ConnectedToAgentTimestamp IS NULL, 1, NULL)) AS NoAnswerContact,
    SUM(ACW) AS ACW,
    COUNT(IF(InitiationMethod = 'TRANSFER', 1, NULL)) AS TransferIn,
    COUNT(IF(CallType = 'transfer', 1, NULL)) AS TransferOut
FROM Reporting_Call_Detail     
WHERE InitiationTimestamp BETWEEN ? AND ?
  AND Channel IN (?)
  AND QueueId IN (?)
GROUP BY QueueId;`
    console.log("Query", query);

    try {
        const queryResp = await rds.getRecordFromRDS(conDB, query,[gracePeriod,startDate,endDate,channel,queues]);
        console.log("response",queryResp);
        return queryResp;
    } catch (error) {
        console.log(error);
        let err = new Error(error);
        return err;
    }
}

function mapQueues(queueMetrics,queues){
    let response = queueMetrics.map(contact => {
        let entry = queues.find(queue => contact.QueueId == queue.QueueId);
        if(entry){
            contact.QueueName = entry.QueueName;
            return contact;
        }
    });
    return response;

}
