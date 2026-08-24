const rds = require("rds");

exports.handler = async (event, context, callback) => {
    const USER_ID = event.headers.userid;
    const SOURCE = event.headers.source;
    event = JSON.parse(event.body);
    console.log("event",event);
    const startDate = event.starttime?event.starttime:null;
    const endDate = event.endtime?event.endtime:null;
    const channels = event.channels?event.channels:null;
    const gracePeriod = parseInt(event.grace_period?event.grace_period:'0');
    const SLA = parseInt(event.SLA?event.SLA:'0');
    console.log("channels", channels);
    let queues = event.queues?event.queues:null;
    console.log("queues", queues);
    
    queues = queues.map(queue => queue.QueueId);
    
    let response = rds.response;
    let conDB;

    try {
        conDB = await rds.createConnectionwithDB(USER_ID, true, SOURCE);
        console.log("database connection created");

        let abandonedContacts = await getAbandonedContacts(startDate,endDate,channels,queues, gracePeriod,SLA, conDB);
        console.log("Abandoned Contacts",{abandonedContacts});
        
        console.log("Ending database connection");
        await rds.endConnection(conDB);
        console.log("database connection ended");

        const finalResponse = mapQueueStats(abandonedContacts,event.queues);
        console.log("Final Response", {finalResponse});
        
        response.statusCode = 200;
        response.body = JSON.stringify(finalResponse);
        callback(null,response);

    } catch (error) {
        console.log(error);
        console.log("ERROR IN CATCH", JSON.stringify(error));
        response.statusCode = 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }



};

// Takes in start time as start date, end time as end date, channels e.g: Voice, chat etc. grace period for short calls and SLA threshold

// The fucntion retrives Abandond Contacts, Total Handled Contacts, Short Contacts, Number of Contacts which had said SLA achieved, Avg. Speed Of Answer
// Avg. ACW Time and Avg. Handle Time
async function getAbandonedContacts(startDate,endDate,channel,queues, gracePeriod,SLA ,conDB){
    let query = `SELECT 
    QueueId, 
    count(IF(ConnectedToAgentTimestamp is not null,1,NULL)) As TotalHandled,
    count(IF(ConnectedToAgentTimestamp is null AND DisconnectReason = 'CUSTOMER_DISCONNECT',1,NULL)) As TotalAbandoned, 
    count(IF(ConnectedToAgentTimestamp is null AND QueueDuration <= ${gracePeriod}, 1 , NULL)) As ShortContacts, 
    count(IF(QueueDuration <= ${SLA},1 ,NULL)) As SLAAchieved, 
    round(avg(case when ConnectedToAgentTimestamp is not null then QueueDuration else null end)) as ASA,
    round(avg(AgentInteractionDuration + ACW)) AS AvgHandleTime,
    round(avg(ACW)) as AvgACW
    from Reporting_Call_Detail
    WHERE 
    InitiationTimestamp  between '${startDate}' AND '${endDate}'
    AND InitiationMethod in ('INBOUND','TRANSFER', 'QUEUE_TRANSFER','WEBRTC_API')   
    AND Channel in (?)
    AND QueueId in (?)
    group by QueueId`;    
    console.log("query: ", query);
    try {
        const contactsAbandoned = await rds.getRecordFromRDS(conDB, query,[channel,queues]);
        return contactsAbandoned;    
    } catch (error) {
        //block returns an error if the query fails
        console.log(error);
        let err = new Error(error);
        return err;
    }
     
}


// this fucntion maps all the recieved objects to queues in the list
function mapQueueStats(abandonedContacts, queues){
    let entry;
    abandonedContacts.forEach(contact => {
        entry = queues.find(queue => contact.QueueId == queue.QueueId);
        if(entry){
            contact.QueueName = entry.QueueName;
        }
    });
    return abandonedContacts;

}