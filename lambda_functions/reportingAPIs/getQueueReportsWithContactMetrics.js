const rds = require("rds");

function parseRequestParams(event) {
  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;
  const body = event.body;

  let orgId = body["orgId"];
  orgId = orgId == [] || orgId == '' ? null : orgId.toString();

  let queueIds = body['queueIds'];
  const queueIdstring = queueIds == [] || queueIds == '' ? null : queueIds.toString();
  const placeholders = queueIds && queueIds.length > 0 ? queueIds.map(() => '?').join(', ') : 'NULL';

  return {
    UserId,
    source,
    startDateTime: body["startDateTime"] || null,
    endDateTime: body["endDateTime"] || null,
    orgId,
    queueIds,
    queueIdstring,
    placeholders
  };
}

function buildOrgSQL(placeholders) {
  return `SELECT ROUND(AVG(if(d.ACW!=0, d.ACW, NULL))) AS ACW,
    ROUND(AVG(CASE WHEN d.InitiationMethod <> 'OUTBOUND' THEN d.QueueDuration END )) AS AverageQueueAnswerTime,
    ROUND(SUM(IFNULL(CAST(d.AgentInteractionDuration AS SIGNED), 0) + IFNULL(CAST(d.CustomerHoldDuration AS SIGNED), 0) + IFNULL(CAST(d.ACW AS SIGNED), 0)) /
    COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW >0 , 1,NULL))) AS AverageHandled,
    ROUND(AVG(case when (d.AgentInteractionDuration > 0)  then (d.AgentInteractionDuration) else null end)) AS AgentInteractionDurationPrevious, 
    ROUND(SUM(IFNULL(CAST(d.AgentInteractionDuration AS SIGNED),0)) / COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0,1,NULL))) AS AgentInteractionDuration,
    ROUND(AVG(d.CustomerHoldDuration)) as CustomerHoldDuration,
    COUNT(IF(d.AgentInteractionDuration > 0 OR (d.ACW > 0),1,NULL)) AS ContactHandled,
    COUNT(if((d.InitiationMethod in ('INBOUND','TRANSFER' , 'QUEUE_TRANSFER') OR d.Channel = 'CHAT') 
       AND d.QueueName IS NOT null AND d.UserId IS NOT NULL,d.InitiationMethod,NULL)) AS ContactHandledIncoming,
    SUM(d.InitiationMethod = 'OUTBOUND' AND d.AgentInteractionDuration > 0) AS ContactHandledOutbound,
    q.QueueName,
    COUNT(d.DequeueTime)  AS ContactQueued,
    COUNT(if(d.CustomerHoldDuration > 0 and (d.DisconnectReason IN ('CUSTOMER_DISCONNECT','AGENT_DISCONNECT')),1,null)) AS ContactHoldDisconnect,
    COUNT(if((d.InitiationMethod = 'INBOUND' OR d.Channel = 'CHAT') AND d.EnqueueTime IS NOT NULL,d.InitiationMethod,NULL)) AS ContactsTranferInFromQueue,
    COUNT(if(d.InitiationMethod = 'OUTBOUND' AND d.QueueId IS NOT NULL,d.InitiationMethod,NULL)) AS ContactsTranferOutFromQueue,
    ROUND((SUM(TIMESTAMPDIFF(SECOND,d.EnqueueTime,d.DequeueTime) <=60)/COUNT(d.EnqueueTime))*100,2) AS ContactDequeuedTime60,
    ROUND((SUM(TIMESTAMPDIFF(SECOND,d.EnqueueTime,d.DequeueTime) <=120)/COUNT(d.EnqueueTime))*100,2) AS ContactDequeuedTime120,
    COUNT(d.DequeueTime) AS ContactDequeued,
    ROUND(AVG(case when d.QueueDuration>0 AND d.UserId IS NULL then d.QueueDuration else null end)) as AverageQueueAbandonTime,
    COUNT(IF( d.InitiationMethod not  IN ('OUTBOUND') AND d.AgentInteractionDuration IS NULL and d.ConnectedToAgentTimestamp is null , 1, NULL)) AS ContactAbandoned
       FROM Reporting_Call_Detail d
  INNER JOIN Queue_Detail q ON d.QueueId = q.QueueID
  LEFT OUTER JOIN Reporting_Call_Detail Callback_detail ON Callback_detail.ContactId = d.InitialContactId AND d.InitiationMethod = 'CALLBACK'
  WHERE d.InitiationTimestamp BETWEEN ? AND ?
    AND FIND_IN_SET(d.QueueId, ifnull(?,d.QueueId))
    AND ( EXISTS (SELECT 1 FROM OrgnizationDDIs ODI WHERE ODI.DDI_Domains = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(ODI.OrgId, ifnull(?,ODI.OrgId))) 
      OR EXISTS (SELECT 1 FROM Organization_Email OE WHERE OE.UserName = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(OE.OrgId, ifnull(?,OE.OrgId)))
          OR EXISTS (SELECT 1 FROM Organization_Facebook F WHERE F.FacebookPageId = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(F.OrgId, ifnull(?,F.OrgId)))
          OR EXISTS (SELECT 1 FROM Organization_Whatsapp OW WHERE OW.WhatsappToNumber = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(OW.OrgId, ifnull(?,OW.OrgId))))
  GROUP BY d.QueueId`;
}

function buildNonOrgSQL(placeholders) {
  return `SELECT 
    ROUND(AVG(IF(d.ACW != 0, d.ACW, NULL))) AS ACW,
    ROUND(AVG(CASE WHEN d.InitiationMethod <> 'OUTBOUND' THEN d.QueueDuration END)) AS AverageQueueAnswerTime,
    ROUND(SUM(IFNULL(CAST(d.AgentInteractionDuration AS SIGNED), 0) +  IFNULL(CAST(d.CustomerHoldDuration AS SIGNED), 0) + 
            IFNULL(CAST(d.ACW AS SIGNED), 0)) / 
        COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL))) AS AverageHandled,
    ROUND(AVG(CASE WHEN d.AgentInteractionDuration > 0 THEN d.AgentInteractionDuration ELSE NULL END)) AS AgentInteractionDurationPrevious,
    ROUND(SUM(IFNULL(CAST(d.AgentInteractionDuration AS SIGNED), 0)) / 
        COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL))) AS AgentInteractionDuration,
    ROUND(AVG(d.CustomerHoldDuration)) AS CustomerHoldDuration,
    COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL)) AS ContactHandled,
    COUNT(IF(d.InitiationMethod IN ('INBOUND', 'WEBRTC_API', 'TRANSFER', 'QUEUE_TRANSFER') OR d.Channel = 'CHAT' 
    AND d.QueueName IS NOT NULL AND d.UserId IS NOT NULL, d.InitiationMethod, NULL)) AS ContactHandledIncoming,
    SUM(d.InitiationMethod = 'OUTBOUND' AND d.AgentInteractionDuration > 0) AS ContactHandledOutbound,
    q.QueueName AS QueueName,
    COUNT(d.DequeueTime)  AS ContactQueued,
    COUNT(IF(d.CustomerHoldDuration > 0 AND d.DisconnectReason IN ('CUSTOMER_DISCONNECT', 'AGENT_DISCONNECT'), 1, NULL)) AS ContactHoldDisconnect,
    COUNT(IF((d.InitiationMethod = 'INBOUND' OR d.Channel = 'CHAT') AND d.EnqueueTime IS NOT NULL, d.InitiationMethod, NULL)) AS ContactsTranferInFromQueue,
    COUNT(IF(d.InitiationMethod = 'OUTBOUND' AND d.QueueId IS NOT NULL, d.InitiationMethod, NULL)) AS ContactsTranferOutFromQueue,
    ROUND((SUM(TIMESTAMPDIFF(SECOND, d.EnqueueTime, d.DequeueTime) <= 60) / COUNT(d.EnqueueTime)) * 100, 2) AS ContactDequeuedTime60,
    ROUND((SUM(TIMESTAMPDIFF(SECOND, d.EnqueueTime, d.DequeueTime) <= 120) / COUNT(d.EnqueueTime)) * 100, 2) AS ContactDequeuedTime120,
    COUNT(d.DequeueTime) AS ContactDequeued,
    ROUND(AVG(CASE WHEN d.QueueDuration > 0 AND d.UserId IS NULL THEN d.QueueDuration ELSE NULL END)) AS AverageQueueAbandonTime,
    COUNT(IF( d.InitiationMethod not  IN ('OUTBOUND') AND d.AgentInteractionDuration IS NULL and d.ConnectedToAgentTimestamp is null , 1, NULL)) AS ContactAbandoned
FROM Reporting_Call_Detail d
INNER JOIN Queue_Detail q ON d.QueueId = q.QueueID
WHERE d.InitiationTimestamp BETWEEN ? AND ?
AND d.QueueId IN (${placeholders})  GROUP BY d.QueueId;`;
}

function getQueryConfig(params) {
  if (params.orgId != null) {
    return {
      sql: buildOrgSQL(params.placeholders),
      field: [params.startDateTime, params.endDateTime, params.queueIdstring, params.orgId, params.orgId, params.orgId, params.orgId]
    };
  }
  return {
    sql: buildNonOrgSQL(params.placeholders),
    field: [params.startDateTime, params.endDateTime, ...params.queueIds]
  };
}

function calculateSLA(item) {
  return {
    SLA60: item.ContactDequeued <= 60 ? item.ContactDequeuedTime60 : 0,
    SLA120: item.ContactDequeued <= 120 ? item.ContactDequeuedTime120 : 0
  };
}

function mapToContact(item) {
  const { SLA60, SLA120 } = calculateSLA(item);
  return {
    QueueName: item.QueueName,
    AverageQueueAbandonTime: item.AverageQueueAbandonTime,
    AverageAfterContactWorkTime: item.ACW,
    AverageQueueAnswerTime: item.AverageQueueAnswerTime,
    AverageHandleTime: item.AverageHandled,
    AverageCustomerHoldTime: item.CustomerHoldDuration,
    AverageAgentInteractionTime: item.AgentInteractionDuration,
    ContactHoldDisconnect: item.ContactHoldDisconnect,
    ContactAbandoned: item.ContactAbandoned,
    ContactsHandled: item.ContactHandled,
    ContactsHandledIncoming: item.ContactHandledIncoming,
    ContactsHandledOutbound: item.ContactHandledOutbound,
    ContactQueued: item.ContactQueued,
    ContactsTransferredInFromQueue: item.ContactsTranferInFromQueue,
    ContactsTransferredOutFromQueue: item.ContactsTranferOutFromQueue,
    Sla60: SLA60,
    Sla120: SLA120
  };
}

function transformResults(result) {
  return result.map(item => {
    console.log(item);
    return mapToContact(item);
  });
}

async function closeConnection(conDB) {
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }
}

async function fetchQueueMetrics(UserId, source, params) {
  const conDB = await rds.createConnectionwithDB(UserId, true, source);
  const { sql, field } = getQueryConfig(params);
  const result = await rds.getRecordFromRDS(conDB, sql, field);
  console.log("result from sql ", result);
  await closeConnection(conDB);
  return result;
}

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  try {
    const params = parseRequestParams(event);
    console.log("source: ", params.source);
    console.log({ orgId: params.orgId });

    const result = await fetchQueueMetrics(params.UserId, params.source, params);

    if (result.length === 0) {
      return callback(null, {
        status: 404,
        message: "No data found",
        body: null
      });
    }

    const Contacts = transformResults(result);
    console.log({ Contacts });

    callback(null, {
      status: 200,
      message: "success",
      body: Contacts
    });
  } catch (error) {
    console.error("Error fetching queue metrics:", error);
    callback(null, {
      status: error.status || 500,
      message: error.message || "Internal server error",
      body: null
    });
  }
};
