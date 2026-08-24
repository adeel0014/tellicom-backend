const rds = require("rds");

exports.handler = async (event, context, callback) => {

  const UserId = event.headers.userid || event.headers.Userid;
  console.log('queryStringParameter:', event.queryStringParameters);
  let ContactId = event.queryStringParameters.initialContactId ? event.queryStringParameters.initialContactId : event.queryStringParameters.contactId;

  const conDB = await rds.createConnectionwithDB(UserId, true);
  let response = rds.response;
  let Response = {};

  const wrapupQuery = fetchWrapUpQuery();
  const tagQuery = fetchTagQuery();
  const contactNotesQuery = fetchContactNotesQuery();
  const sql = fetchContactDetailQuery();
  const summaryQuery = fetchSummaryQuery(); 
  
  const associatedContactIds = fetchAssociatedContactIdsQuery();

  try {
    let callDetailQueryResult = await rds.getRecordFromRDS(conDB, sql, [ContactId]);

    const associatedContactsQueryResult = await rds.getRecordFromRDS(conDB, associatedContactIds, [ContactId]);

    if (associatedContactsQueryResult.length > 0 && callDetailQueryResult.length == 0) {
      ContactId = associatedContactsQueryResult[0].ContactIds;
      callDetailQueryResult = await rds.getRecordFromRDS(conDB, sql, [ContactId]);
      associatedContactsQueryResult.shift();
    }

    const promises = [
      rds.getRecordFromRDS(conDB, wrapupQuery, [ContactId]),
      rds.getRecordFromRDS(conDB, tagQuery, [ContactId]),
      rds.getRecordFromRDS(conDB, contactNotesQuery, [ContactId]),
      rds.getRecordFromRDS(conDB, summaryQuery, [ContactId]),
    ];


    const [wrapUpQueryResult, tagQueryResult, contactNoteQueryResult, summaryQueryResult] = await Promise.all(promises);
    callDetailQueryResult[0].ScreenRecording = !!callDetailQueryResult[0]?.ScreenRecording;
    Response.data = callDetailQueryResult[0];
    if (contactNoteQueryResult.length > 0) Response.ContactNotes = contactNoteQueryResult[0].ContactNotes;
    if (tagQueryResult.length > 0) Response.Tags = safeJsonParse(tagQueryResult[0].ContactTags);
    if (wrapUpQueryResult.length > 0) Response.Wrapups = safeJsonParse(wrapUpQueryResult[0].WrapUpData);
    if (summaryQueryResult.length > 0) {Response.ContactSummary = summaryQueryResult[0].Summary}
    if (associatedContactsQueryResult && associatedContactsQueryResult.length > 0) {
      const associatedContacts = associatedContactsQueryResult.map(obj => obj.ContactIds);
      Response.AssociatedContactIds = associatedContacts;

    }
    response.statusCode = 200;
    await rds.endConnection(conDB);
    response.body = JSON.stringify(Response);
    callback(null, response);
  }
  catch (error) {
    console.log("Error in getting Meta data IE:",{error,userId: event.headers?.userid || null,event});
    let connectionCheck = await rds.checkConnection(conDB);
    if (connectionCheck) {
      await rds.endConnection(conDB);
    }
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch (e) {
    const sanitized = str.replace(/":\s*"(.*?)"/g, (match, val) => `: "${val.replace(/"/g, '\\"')}"`);
    try { return JSON.parse(sanitized); }
    catch (e2) { console.log('safeJsonParse failed:', str); return []; }
  }
}

function fetchAssociatedContactIdsQuery() {
  return `Select ContactId as ContactIds from Reporting_Call_Detail
where initialContactId = ?`;
}

function fetchContactDetailQuery() {
  return `SELECT
    rcd.Channel,
    rcd.RecordingId,
    rcd.ContactAddress,
    rcd.InitiationMethod,
    rcd.QueueName,
    rcd.CallType,
    rcd.InitiationTimestamp,
    rcd.AgentInteractionDuration,
    rcd.ConnectedToAgentTimestamp,
    rcd.CustomerHoldDuration,
    rcd.NextContactId,
    rcd.ContactId,
    rcd.ThreadId,
    rcd.PreviousContactId,
    rcd.ACW,
    rcd.QueueDuration,
    rcd.UserHierarchy,
    rcd.Attributes,
    rcd.ScreenRecordingPath AS ScreenRecording,
    u.FirstName,
    u.LastName,
    rcd.NumberOfHolds,
    rcd.RoutingProfileName,
    rcd.QueueDuration,
    rcd.ContactId,
    GROUP_CONCAT(DISTINCT CONCAT('"', u1.FirstName, ' ', u1.LastName, '"')) AS NextParticipants,
    GROUP_CONCAT(DISTINCT CONCAT('"', u2.FirstName, ' ', u2.LastName, '"')) AS PreviousParticipants,
    (COALESCE(rcd.AgentInteractionDuration, 0) + COALESCE(rcd.ACW, 0) + COALESCE(rcd.CustomerHoldDuration, 0)) AS TotalDuration 
FROM
    Reporting_Call_Detail rcd
    LEFT JOIN Reporting_Call_Detail rcdu ON rcd.NextContactId = rcdu.ContactId
    LEFT JOIN Users u1 ON rcdu.UserId = u1.UserId
    LEFT JOIN Reporting_Call_Detail rcdp ON rcd.PreviousContactId = rcdp.ContactId
    LEFT JOIN Users u2 ON rcdp.UserId = u2.UserId
    LEFT JOIN Users u ON rcd.UserId = u.UserId

WHERE
rcd.ContactId = ?
GROUP BY
    rcd.ContactId`;
}

function fetchContactNotesQuery() {
  return `SELECT Description as ContactNotes
        FROM Contact_Notes 
        WHERE ContactId = ?
        ORDER BY IFNULL(UpdatedDate, CreatedDate) DESC
        LIMIT 1`;
}

function fetchTagQuery() {
  return `SELECT
CONCAT('[', GROUP_CONCAT('{"TagId":', t.TagId, ',"Name":"', t.Name, '"}'), ']') AS ContactTags
    FROM
    Contact_Tag ct
    LEFT JOIN Tag t ON ct.TagId = t.TagId
WHERE
ct.ContactId = ?
GROUP BY
    ct.ContactId`;
}

function fetchWrapUpQuery() {
  return `SELECT
CONCAT('[', GROUP_CONCAT('{"WrapupId":', w.WrapupId, ',"Name":"', w.Name, '"}'), ']') AS WrapUpData
FROM
Contact_Wrapup cw
    LEFT JOIN Wrapup_Codes w ON cw.WrapupId = w.WrapupId
WHERE
cw.ContactId = ?
GROUP BY
cw.ContactId;`;
}

function fetchSummaryQuery() {
  return `SELECT
    Summary 
  FROM
    Post_Contact_Analytics
  WHERE
    ContactId = ?;`;
}