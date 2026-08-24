const rds = require("rds");

exports.handler = async(event, context, callback)=>{
    console.log("Event", event);

    let UserID = event.headers.userid;
    let source = event.headers.source;
    console.log("source: ",source);
    let res;
    
    let startDate = event["startDate"] ? event ["startDate"]: null;
    let endDate   = event["endDate"] ? event ["endDate"]: null;
    let eventType = event["eventType"] ? event["eventType"] : null
    
    let conDB = await rds.createConnectionwithDB(UserID, true,source);
    let sql = `select count(*) as total, 
    sum(case when Feedback=1 then 1 else 0 end)  as negative,
    sum(case when Feedback=5 then 1 else 0 end)  as neutral,
    sum(case when Feedback=10 then 1 else 0 end)  as positive 
    from Agent_Feedback`;
    
    if(startDate && endDate ){
        sql = sql + " where Date >= '"+startDate+"'  AND Date <='"+endDate+"'"
    }
    
    if(eventType){
        sql = sql + "AND find_in_set(eventType,'"+eventType+"')"
    }
    console.log({sql});
    const result = await rds.getRecordFromRDS(conDB, sql, [UserID]);

    try{
        console.log("Ending Connection with DB", conDB.threadId);
        await rds.endConnection(conDB);
    }
    catch(err){
        console.log("ERROR IN ENDING CONNECTION", err);
        console.log("ThreadId", conDB.threadId);
    }
    let list = [];
    if(result.length > 0){
        for(const item of result){
            res = {
                total: item.total,
                negative: item.negative,
                neutral: item.neutral,
                positive: item.positive
            };
        list.push(res);
        }
       callback(null, list);
       console.log("QUERY IS ENDED");
    }
};