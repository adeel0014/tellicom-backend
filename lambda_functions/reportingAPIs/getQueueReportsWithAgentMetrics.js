const rds = require("rds");

exports.handler = async (event, context, callback) => {
 console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ",source);
  event = event.body;
  let startDateTime = event["startDateTime"] ? event["startDateTime"] : null;
  let endDateTime = event["endDateTime"] ? event["endDateTime"] : null;
  let userName = event['userName'];
  userName = userName == [] || userName == ''?null:userName.toString()


  let Contacts = [];
  let sql, sql2;
  let field = [];
  // allows for using callbacks as finish/error-handlers
  // TODO: "ContactsTransferedOutExternal" & "ContactsTransferedOutInternal" will not match with Amazon Connect reports, need to discuss on these 2 attributes
      sql = `SELECT ROUND(avg(acw)) as AverageACW, 
      ROUND(avg(d.AgentInteractionDuration)) as AgentInteractionDurationAvg, 
      AVG(COALESCE(d.CustomerHoldDuration,0) + COALESCE(d.AgentInteractionDuration,0) + COALESCE(d.ACW,0)) AS AVGTime, 
      ROUND(avg(if(d.CustomerHoldDuration > 0, d.CustomerHoldDuration, null))) as CustomerHoldDurationAvg,
      sum(d.AgentInteractionDuration) as AgentInteractionDuration, 
      sum(d.CustomerHoldDuration) as CustomerHoldDuration, 
      sum(d.ACW) as ACW, 
      sum(d.AgentInteractionDuration) as BusyTime,
      count(if(d.AgentInteractionDuration > 0,1,null)) as ContactHandled, 
      sum(d.InitiationMethod IN ('INBOUND','TRANSFER','QUEUE_TRANSFER','WEBRTC_API') AND d.AgentInteractionDuration > 0 ) as ContactHandledIncoming,
      sum(d.InitiationMethod = 'CALLBACK') as ScheduleCallBack, 
      sum(if(d.InitiationMethod = 'OUTBOUND' and AgentInteractionDuration is not null AND d.AgentInteractionDuration > 0 and d.Channel != 'EMAIL',1,0)) as ContactHandledOutbound, 
      sum(if(d.InitiationMethod IN ('OUTBOUND','TRANSFER') and d.CallType="Transfer",1,0)) AS ContactsTransferedOutExternal, 
      sum(if(d.InitiationMethod IN ('TRANSFER','INBOUND') and d.CallType="simple",1,0)) AS ContactsTransferedOutInternal, 
      count(if(d.CustomerHoldDuration > 0,1,null)) as NumberofHolds,
      sum(if(d.calltype = 'Transfer',1,0)) as ContactTransferedOut ,
      u.FirstName,u.LastName, u.UserId FROM Reporting_Call_Detail d 
      INNER JOIN Users u ON d.UserId = u.UserId 
      AND d.InitiationTimestamp between ? and ? 
      AND FIND_IN_SET(u.UserName, ?) 
      AND Channel not in( 'EMAIL','Task')
      group by u.FirstName,u.LastName, u.UserId`;

      sql2 = `SELECT SUM(IF(ev.CurrentContactState = 'MISSED' AND CurrentContactChannel = 'CHAT',1,0)) AS ChatsMissed, 
      SUM(IF(ev.CurrentContactState = 'MISSED' AND CurrentContactChannel = 'VOICE',1,0)) AS CallsMissed,
      SUM(IF((ev.PreviousState != 'Offline'),timestampdiff(SECOND,ev.PreviousStateTime,ev.CurrentStateTime),0)) AS onlineTime, 
      SUM(IF(ev.PreviousState IN ('Available','Ready'),timestampdiff(SECOND,ev.PreviousStateTime,ev.CurrentStateTime),0)) AS readyTime, 
      SUM(IF(ev.PreviousState NOT IN ('Available','Ready','Offline') ,timestampdiff(SECOND,ev.PreviousStateTime,ev.CurrentStateTime),0)) AS NotReadyTime, 
      SUM(IF(ev.CurrentState IN ('Available','Ready') AND (ev.ContactId is NULL OR ev.ContactId = 'null') ,timestampdiff(SECOND,ev.PreviousStateTime,ev.CurrentStateTime),0)) AS IdleTime, 
      SUM(timestampdiff(SECOND, ev.PreviousContactStartTime,ev.CurrentContactStartTime)) AS AgentOnContactTime, 
      CONCAT(u.FirstName," ", u.LastName) AS AgentName, ev.UserId FROM Reporting_User_Event_Detail
      ev INNER JOIN Users u ON ev.UserId = u.UserId 
      WHERE ev.EventTimeStamp BETWEEN ? AND ? 
      AND ev.EventType = "STATE_CHANGE" AND FIND_IN_SET(u.UserName, ?) 
      GROUP BY ev.UserId;`;
       field = [startDateTime, endDateTime, userName]
console.log({field})
  let conDB = await rds.createConnectionwithDB(UserId,true,source);
  const result = await rds.getRecordFromRDS(conDB, sql, field);
  console.log("RESULT FORM REPORTING TABLE",result);
  const userEvents = await rds.getRecordFromRDS(conDB, sql2, field);
    console.log("RESULT FORM REPORTING TABLE1",userEvents);

  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }

  if (result.length > 0) {
    userEvents.forEach((element) => {
      result.forEach((res) => {
        if (element.UserId === res.UserId) {
          Contacts.push({
            Agent: res.FirstName + " " + res.LastName, //done
            AgentOnContactTime:
              Number(res.AgentInteractionDuration) + Number(res.CustomerHoldDuration) + Number(res.ACW), //done
            AverageAfterContactWorkTime: res.AverageACW, //done
            AverageHandleTime: res.AVGTime, //done
            AverageCustomerHoldTime: res.CustomerHoldDurationAvg, //done
            AverageAgentInteractionTime: res.AgentInteractionDurationAvg, //done
            AverageAnswerTime:
              (res.ContactHandled/
                (element.CallsMissed + element.ChatsMissed + res.ContactHandled)) *
              100,
            ContactsHandled: res.ContactHandled , //done
            ContactsHandledIncoming: res.ContactHandledIncoming, //done
            ScheduleCallBack: res.ScheduleCallBack,
            ContactsHandledOutbound: res.ContactHandledOutbound, //done
            ContactTransferedOut: res.ContactTransferedOut, //done
            ContactsTransferedOutExternal: res.ContactTransferedOut, //done
            ContactsTransferedOutInternal: res.ContactsTransferedOutInternal, //done
            NumberofHolds: res.NumberofHolds, //done
            IdleTime: element.readyTime - res.BusyTime,
            NonProductiveTime: element.NotReadyTime,
            ContactsMissed: Number(element.CallsMissed) + Number(element.ChatsMissed),
            OnlineTime: element.onlineTime,
          });
        }
      });
    });
    console.log({Contacts})
    callback(null, {
      status: 200,
      message: "success",
      body: Contacts,
    });
  } else {
    callback(null, {
      status: 404,
      message: "No data found",
      body: null,
    });
  }
};
