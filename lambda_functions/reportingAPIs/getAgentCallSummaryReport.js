const rds = require("rds");

exports.handler = async (event, context, callback) => {
 console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ",source);
  event = event.body;
  let startDate = event["startDate"] ? event["startDate"] : null;
  let endDate = event["endDate"] ? event["endDate"] : null;
  let userName = event['userName'];
  userName = userName == [] || userName == ''?null:userName.toString()
  let queueIds = event['queueIds'];
  queueIds = queueIds == [] || queueIds == ''?null:queueIds.toString()
  
  let getAgentCallSummary,conDB, obj;
  let field = [];
  
      getAgentCallSummary = `SELECT u.UserName, CONCAT(IFNULL(u.FirstName,''), ' ', IFNULL(u.LastName,'')) AS AgentName,  
      SUM(if(d.InitiationMethod in ('INBOUND','WEBRTC_API') and ifnull(d.CallType,'') <> 'conference',1,0)) AS TotalInbound,
SUM(if(d.InitiationMethod = 'OUTBOUND',1 ,0)) as TotalOutbound,
 Round(SUM(if(d.InitiationMethod != 'OUTBOUND' AND d.Channel = 'VOICE' ,AgentInteractionDuration,0))/SUM(if(d.Channel = 'VOICE',d.InitiationMethod!= 'OUTBOUND',0))) as AvgInboundTotalTalkTime ,
 Round(SUM(if(d.InitiationMethod != 'OUTBOUND' AND d.Channel = 'VOICE',d.CustomerHoldDuration ,0))/SUM(if(d.Channel = 'VOICE',d.InitiationMethod!= 'OUTBOUND',0))) as AvgInboundHoldTime,
 Round(SUM(if(d.InitiationMethod != 'OUTBOUND' AND d.Channel = 'VOICE',d.ACW ,0))/SUM(if(d.Channel = 'VOICE',d.InitiationMethod!= 'OUTBOUND',0))) as AvgInboundWrapupTime,
 Round(SUM(if(d.InitiationMethod = 'OUTBOUND',d.AgentInteractionDuration ,0))/SUM(if(d.InitiationMethod = 'OUTBOUND',1,0))) as AvgOutboundTotalTalkTime,
 Round(SUM(if(d.InitiationMethod = 'OUTBOUND',d.CustomerHoldDuration ,0))/SUM(if(d.InitiationMethod = 'OUTBOUND',1,0))) as AvgOutboundHoldTime,
  Round(SUM(if(d.InitiationMethod = 'OUTBOUND',d.ACW ,0))/SUM(if(d.InitiationMethod = 'OUTBOUND',1,0))) as AvgOutboundWrapupTime,
 SUM(if(d.CallType = 'transfer',1,0)) as TransferOut,
 SUM(if(d.InitiationMethod = 'TRANSFER',1,0)) as TransferIn,
 SUM(if(d.InitiationMethod = 'CALLBACK',1,0)) as CallBack,
 SUM(if(d.CallType = 'conference',1,0)) as Conference
from Reporting_Call_Detail d
INNER JOIN Users u on u.UserId = d.UserId
WHERE d.InitiationTimestamp between ? and ?
  AND d.Channel = 'VOICE'
  AND FIND_IN_SET(u.username, ifnull(?,u.username))
  AND FIND_IN_SET(d.QueueId, ifnull(?,d.QueueId))
GROUP BY d.UserId`;
       field = [startDate, endDate, userName, queueIds]

  try{
  conDB = await rds.createConnectionwithDB(UserId,true,source);
  const result = await rds.getRecordFromRDS(conDB, getAgentCallSummary, field);
  console.log("getAgentCallSummaryResult", result);
  if (result.length > 0) {
   obj ={
    status: "200",
    body: []
   }
    for(const item of result){
     obj.body.push({
        UserName: item.UserName,
        AgentName: item.AgentName,
        TotalInbound: item.TotalInbound,
        TotalOutbound: item.TotalOutbound,
        AvgInboundTotalTalkTime: item.AvgInboundTotalTalkTime,
        AvgInboundHoldTime: item.AvgInboundHoldTime,
        AvgInboundWrapupTime: item.AvgInboundWrapupTime,
        AvgOutboundTotalTalkTime: item.AvgOutboundTotalTalkTime,
        AvgOutboundHoldTime: item.AvgOutboundHoldTime,
        AvgOutboundWrapupTime: item.AvgOutboundWrapupTime,
        TransferIn: item.TransferIn,
        TransferOut: item.TransferOut,
        CallBack: item.CallBack,
        Conference: item.Conference
     })
    }
  }
  }catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: err,
      })
    );
  }finally{
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
   callback(null,obj
   )
  }
};
