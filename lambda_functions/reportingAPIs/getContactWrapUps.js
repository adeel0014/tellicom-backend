const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ", source);
  event = event.body;

  let startDateTime = event["startDateTime"] || null;
  let endDateTime = event["endDateTime"] || null;
  let callType = event['callType'] ? event['callType'] : null;
  let channel = event['channel'] ? event['channel'].map(type => type.toUpperCase()).toString() : null;
  let orgId = event['orgId'] ? event['orgId'].toString() : null;  

  if (channel?.includes('VOICE')) {
    if (callType) {
      callType.push('WEBRTC_API');
    } else {
      callType = ['WEBRTC_API'];
    }
  }
  // Convert callType back to a string
  callType = callType ? callType.map(type => type.toUpperCase()).toString() : null;
  let wrapupIds = event['wrapupIds'];
  wrapupIds = wrapupIds == [] || wrapupIds == '' ? null : wrapupIds.toString();

  let conDB = await rds.createConnectionwithDB(UserId, true, source);
  let wrapupMap = {};
  let wrapupQuery, field;
  try {
    if (orgId) {
      console.log('WITH ORGANIZATION');
      wrapupQuery = `SELECT
        Contact_Wrapup.WrapupId,
        Wrapup_Codes.Name,
        COUNT(Contact_Wrapup.ContactId) AS wrapupContactCounts
        FROM
        Contact_Wrapup
        INNER JOIN 
        Reporting_Call_Detail ON Contact_Wrapup.ContactId = Reporting_Call_Detail.ContactId
        LEFT JOIN 
        Wrapup_Codes ON Contact_Wrapup.WrapupId = Wrapup_Codes.WrapupId
        WHERE
        InitiationTimestamp BETWEEN ? AND ?
        AND FIND_IN_SET(Contact_Wrapup.WrapupId, ?)
        AND (
            FIND_IN_SET(Channel, ?)
            AND FIND_IN_SET(InitiationMethod, ?)
        )
        AND (
            EXISTS (
                SELECT 1 
                FROM OrgnizationDDIs ODI 
                WHERE 
                    ODI.DDI_Domains = IFNULL(Reporting_Call_Detail.DNIS, Reporting_Call_Detail.DNIS) 
                    AND FIND_IN_SET(ODI.OrgId, IFNULL(?, ODI.OrgId))
            ) 
            OR EXISTS (
                SELECT 1 
                FROM Organization_Email OE 
                WHERE 
                    OE.UserName = IFNULL(Reporting_Call_Detail.DNIS, Reporting_Call_Detail.DNIS) 
                    AND FIND_IN_SET(OE.OrgId, IFNULL(?, OE.OrgId))
            )
            OR EXISTS (
                SELECT 1 
                FROM Organization_Facebook F 
                WHERE 
                    F.FacebookPageId = IFNULL(Reporting_Call_Detail.DNIS, Reporting_Call_Detail.DNIS) 
                    AND FIND_IN_SET(F.OrgId, IFNULL(?, F.OrgId))
            )
            OR EXISTS (
                SELECT 1 
                FROM Organization_Whatsapp OW 
                WHERE 
                    OW.WhatsappToNumber = IFNULL(Reporting_Call_Detail.DNIS, Reporting_Call_Detail.DNIS) 
                    AND FIND_IN_SET(OW.OrgId, IFNULL(?, OW.OrgId))
            )
        )
        GROUP BY
        Contact_Wrapup.WrapupId
        ORDER BY 
        wrapupContactCounts DESC;`;
      field = [startDateTime, endDateTime, wrapupIds, channel, callType, orgId, orgId, orgId, orgId];
    } else {
      console.log('WITHOUT ORGANIZATION');
      wrapupQuery = `SELECT
        Contact_Wrapup.WrapupId,
        Wrapup_Codes.Name,
        COUNT(Contact_Wrapup.ContactId) AS wrapupContactCounts
        FROM
        Contact_Wrapup
        INNER JOIN 
        Reporting_Call_Detail ON Contact_Wrapup.ContactId = Reporting_Call_Detail.ContactId
        LEFT JOIN 
        Wrapup_Codes ON Contact_Wrapup.WrapupId = Wrapup_Codes.WrapupId
        WHERE
        InitiationTimestamp BETWEEN ? AND ?
        AND FIND_IN_SET(Contact_Wrapup.WrapupId, ?)
        AND FIND_IN_SET(Channel, ?)
        AND FIND_IN_SET(InitiationMethod, ?)
        GROUP BY
        Contact_Wrapup.WrapupId
        ORDER BY 
        wrapupContactCounts DESC;`;
      field = [startDateTime, endDateTime, wrapupIds, channel, callType];
    }
    
    let wrapupResults = await rds.getRecordFromRDS(conDB, wrapupQuery, field);
    console.log({ wrapupResults });

    wrapupResults.forEach((w) => {
      wrapupMap[w.Name] = w.wrapupContactCounts;
    });

    await rds.endConnection(conDB);

    callback(null, {
      status: 200,
      message: "Wrapup hash map generated successfully",
      body: wrapupMap,
    });
  } catch (err) {
    console.log("ERROR: ", err);
    callback(null, {
      status: 500,
      message: "Error generating wrapup hash map",
      body: null,
    });
  }
};