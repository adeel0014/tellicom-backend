const rds = require("rds");
exports.handler = async function(event, context, callback) {
    console.log("Events:", event);

    const UserId = event.headers.userid || event.headers.Userid;
    const payload = event["pathParameters"];
    console.log("Payload:::", payload);
    const response = rds.response;
    let queues;
    try {
        const conDB = await rds.createConnectionwithDB(UserId, true);
        const sql = `SELECT qrp.QueueId , qd.QueueName FROM Queue_Routing_Profile qrp inner join Queue_Detail qd on qrp.QueueId = qd.QueueId  WHERE RoutingProfileId = ?`;
        const result = await rds.getRecordFromRDS(conDB, sql, [payload.routingprofileid]);
        console.log("Queues::",result);
        await rds.endConnection(conDB);
        if(result.length > 0){
            queues = result.filter((v, i, result) => result.findIndex(t => (t.QueueId === v.QueueId)) === i);
            console.log("FilteredQueues:::", queues);
            response.statusCode = 200;
            response.body = JSON.stringify(queues);
            console.log("Response::", response);
        }else{
            response.statusCode = 404;
            response.body = "No Queues Found";
        }
        callback(null,response);
    }
    catch (err) {
        console.log("Error in Catch:",err);
        response.statusCode = err.statusCode ? err.statusCode : 500;
        response.body = err.message;
        callback(null, response);
    }
};