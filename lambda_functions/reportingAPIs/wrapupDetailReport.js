const rds = require("rds")

exports.handler = async(event, context, callback) => {
  console.log("Events:", event);
  

  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;
  console.log("source: ",source);
  event = event.body;

  const startDateTime = event["startDateTime"] || null;
  const endDateTime = event["endDateTime"] || null;
  const orgId = event['orgId'] ? event['orgId'].toString() : null;
  const wrapupId = event['wrapupId'];
  const channel = event['channel'] ? event['channel'].map(type => type.toUpperCase()).toString() : null;
  let callType = event['callType'] ? event['callType'] : null;
  const limit = event['limit'] || 100;
  const offset = event['offset'] || 0;
  if (channel?.includes('VOICE')) {
    if (callType) {
      callType.push('WEBRTC_API');
    } else {
      callType = ['WEBRTC_API'];
    }
  }
  // Convert callType back to a string
  callType = callType ? callType.map(type => type.toUpperCase()).toString() : null;

  const conDB = await rds.createConnectionwithDB(UserId, true, source);

  // Execute the WrapUpData query separately
  let wrapupSql = `SELECT c.ContactId, GROUP_CONCAT(w.Name) AS WrapUpData
                   FROM Wrapup_Codes w
                   LEFT OUTER JOIN Contact_Wrapup c ON c.WrapupId = w.WrapupId
                   GROUP BY c.ContactId`;
  const wrapupResults = await rds.getRecordFromRDS(conDB, wrapupSql, []);

  // Create a map for WrapUpData with ContactId as the key
  const wrapupMap = new Map();
  wrapupResults.forEach(row => {
    wrapupMap.set(row.ContactId, row.WrapUpData);
  });

  let sql, field;

  if (orgId != null) {
    sql = `SELECT
    rcd.ContactId,
    rcd.ContactAddress,
    rcd.InitiationTimestamp,
    rcd.Channel,
    rcd.InitiationMethod,
    rcd.CustomerHoldDuration,
    rcd.ACW,
    rcd.ConnectedToAgentTimestamp,
    rcd.AgentInteractionDuration,
    rcd.QueueName,
    rcd.Feedback as Score,
    u.FirstName,
    u.LastName,
    u.UserName,
    (
        SELECT
            Description
        FROM
            Contact_Notes CN
        WHERE
            CN.ContactId = rcd.ContactId
        Limit
            1
    ) ContactNotes, (
        SELECT
            GROUP_CONCAT(t.Name)
        FROM
            Tag t
            LEFT OUTER JOIN Contact_Tag c ON c.TagId = t.TagId
        WHERE
            c.ContactId = rcd.ContactId
        GROUP BY
            c.ContactId
    ) AS ContactTags
    FROM
    Reporting_Call_Detail rcd,
    Contact_Wrapup cw,
    Users u
    WHERE
    u.UserId = rcd.UserId
    AND cw.ContactId = rcd.ContactId
    AND FIND_IN_SET(Channel, ?)
    AND FIND_IN_SET(InitiationMethod, ?)
    AND cw.WrapupId = ?
    AND InitiationTimestamp BETWEEN ? AND ?
    AND ( EXISTS (SELECT 1 FROM OrgnizationDDIs ODI WHERE ODI.DDI_Domains = IFNULL(rcd.DNIS,rcd.DNIS) AND FIND_IN_SET(ODI.OrgId, IFNULL(?,ODI.OrgId))) 
    OR EXISTS (SELECT 1 FROM Organization_Email OE WHERE OE.UserName = IFNULL(rcd.DNIS,rcd.DNIS) AND FIND_IN_SET(OE.OrgId, IFNULL(?,OE.OrgId)))
    OR EXISTS (SELECT 1 FROM Organization_Facebook F WHERE F.FacebookPageId = IFNULL(rcd.DNIS,rcd.DNIS) AND FIND_IN_SET(F.OrgId, IFNULL(?,F.OrgId)))
    OR EXISTS (SELECT 1 FROM Organization_Whatsapp OW WHERE OW.WhatsappToNumber = IFNULL(rcd.DNIS,rcd.DNIS) AND FIND_IN_SET(OW.OrgId, IFNULL(?,OW.OrgId))))
    LIMIT ? OFFSET ?`;
    field = [channel, callType, wrapupId, startDateTime, endDateTime, orgId, orgId, orgId, orgId, limit, offset];
  } else {
    console.log('NO ORGANIZATION');
    sql = `SELECT
    rcd.ContactId,
    rcd.ContactAddress,
    rcd.InitiationTimestamp,
    rcd.Channel,
    rcd.InitiationMethod,
    rcd.CustomerHoldDuration,
    rcd.ACW,
    rcd.ConnectedToAgentTimestamp,
    rcd.AgentInteractionDuration,
    rcd.QueueName,
    rcd.Feedback as Score,
    u.FirstName,
    u.LastName,
    u.UserName,
    (
        SELECT
            Description
        FROM
            Contact_Notes CN
        WHERE
            CN.ContactId = rcd.ContactId
        Limit
            1
    ) ContactNotes, (
        SELECT
            GROUP_CONCAT(t.Name)
        FROM
            Tag t
            LEFT OUTER JOIN Contact_Tag c ON c.TagId = t.TagId
        WHERE
            c.ContactId = rcd.ContactId
        GROUP BY
            c.ContactId
    ) AS ContactTags
    FROM
    Reporting_Call_Detail rcd,
    Contact_Wrapup cw,
    Users u
    WHERE
    u.UserId = rcd.UserId
    AND cw.ContactId = rcd.ContactId
    AND FIND_IN_SET(Channel, ?)
    AND FIND_IN_SET(InitiationMethod, ?)
    AND cw.WrapupId = ?
    AND InitiationTimestamp BETWEEN ? AND ?
    LIMIT ? OFFSET ?`;
    field = [channel, callType, wrapupId, startDateTime, endDateTime, limit, offset];
  }

  const result = await rds.getRecordFromRDS(conDB, sql, field);
  try {
    console.log("Ending SECOND Connection Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  } catch (err) {
    console.log("ERROR IN END CONNECTION", err);
    console.log("THREAD ID", conDB.threadId);
  }

  if (result.length > 0) {
    const mappedResults = result.map(item => ({
      ContactId: item.ContactId,
      StartTime: item.InitiationTimestamp,
      Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
      Phone: item.ContactAddress,
      InitiationMethod: item.InitiationMethod,
      Channel: item.Channel,
      Queue: item.QueueName,
      Nps: item.Score,
      AgentName: `${item.FirstName} ${item.LastName}`,
      CustomerName: item.CustomerLastName ? `${item.CustomerFirstName} ${item.CustomerLastName}` : item.CustomerFirstName,
      Wrapup: wrapupMap.get(item.ContactId) ? wrapupMap.get(item.ContactId).split(",") : [],
      Tag: item.ContactTags ? item.ContactTags.split(",") : [],
      Notes: item.ContactNotes
    }));

    callback(null, {
      status: 200,
      message: "Success",
      body: mappedResults,
    });
  } else {
    callback(null, {
      status: 404,
      message: "No data found",
      body: null,
    });
  }
};