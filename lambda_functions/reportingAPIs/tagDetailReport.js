const rds = require("rds");
exports.handler = async (event, context, callback) => {
    console.log("Events:", event);

    let response = rds.response;
    try {
        const { userid, source } = event.headers;
        event = JSON.parse(event.body);
        console.log("body event: ", event);
        let { orgId, tagIds, callType, channel, startDateTime, endDateTime } = extractValues(event);
        const tagData = {source, orgId, tagIds, startDateTime, endDateTime, callType, channel};
        let resultOfQuery = await getRecordForTag(userid, tagData);
        if (resultOfQuery == 0) {
            response.statusCode = 204;
            response.body = JSON.stringify({ message: 'No data found' });

        }
        else {
            response.statusCode = 200;
            response.body = JSON.stringify(resultOfQuery);
            console.log("response: ", response.body);

        }

    }
    catch (error) {
        console.log({
            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({
            response
        });
    }
    finally {
        callback(null, response);
    }
}

async function getRecordForTag(userid, tagData) {
    const {source, orgId, tagIds, startDateTime, endDateTime, callType, channel} = tagData;
    const conDB = await rds.createConnectionwithDB(userid, true, source);
    let sql;
    let field;
    // allows for using callbacks as finish/error-handlers        console.log("ORGANIZATION ID", orgId);
    let organizationFilter = '';
    if (orgId) {
        organizationFilter = `AND ( EXISTS (SELECT 1 FROM OrgnizationDDIs ODI WHERE ODI.DDI_Domains = ifnull(DNIS,DNIS)
            AND FIND_IN_SET(ODI.OrgId, ifnull(?,ODI.OrgId)))                 
            OR EXISTS (SELECT 1 FROM Organization_Email OE WHERE OE.UserName = ifnull(DNIS,DNIS)
            AND FIND_IN_SET(OE.OrgId, ifnull(?,OE.OrgId)))      
            OR EXISTS (SELECT 1 FROM Organization_Facebook F WHERE F.FacebookPageId = ifnull(DNIS,DNIS)
            AND FIND_IN_SET(F.OrgId, ifnull(?,F.OrgId)))            
            OR EXISTS (SELECT 1 FROM Organization_Whatsapp OW WHERE OW.WhatsappToNumber = ifnull(DNIS,DNIS) 
            AND FIND_IN_SET(OW.OrgId, ifnull(?,OW.OrgId))))`;
    }
    sql = `SELECT
            COUNT( d.ContactId) AS TotalCount,
            t.TagId,
            t.Name 
            FROM Tag t
            INNER JOIN Contact_Tag c ON c.TagId = t.TagId
            INNER JOIN Reporting_Call_Detail d ON c.ContactId = d.ContactId
			INNER JOIN Users u ON d.UserID = u.UserID
            WHERE FIND_IN_SET(t.TagId, ?)
             ${organizationFilter}
            AND d.InitiationTimestamp BETWEEN  ? AND ?
            AND FIND_IN_SET(d.InitiationMethod, ?)
            AND FIND_IN_SET(d.Channel, ?)
            GROUP BY t.TagId,t.Name ;`;
    field = [tagIds, startDateTime, endDateTime, callType, channel];
    if (orgId) {
        for (let i = 0; i < 4; i++) {
            field.splice(1, 0, orgId);
        }
    }
    let resultOfQuery = await rds.getRecordFromRDS(conDB, sql, field);
    await rds.endConnection(conDB);
    console.log("resultOfQuery: ", resultOfQuery, typeof resultOfQuery);
    return resultOfQuery;
}

function extractValues(event) {
    let startDateTime = event["startDateTime"] ? event["startDateTime"] : null;
    let endDateTime = event["endDateTime"] ? event["endDateTime"] : null;


    let callType = event['callType'];
    if (callType.includes("Inbound")) {
        callType = callType.concat("TRANSFER");
    }
    console.log({ callType });
    console.log("callType comma separated string", callType);

    let channel = event['channel'];
    if (channel?.includes('VOICE')) {
        if (callType) {
          callType.push('WEBRTC_API');
        } else {
          callType = ['WEBRTC_API'];
        }
      }
      // Convert callType back to a string
    callType = callType ? callType.map(type => type.toUpperCase()).toString() : null;
    channel = channel == '' ? null : channel.map(type => type.toUpperCase()).toString();
    let orgId = event['orgId'];
    orgId = orgId == [] || orgId == '' ? null : orgId.toString();
    let tagIds = event['tagIds'];
    tagIds = tagIds == [] || tagIds == '' ? null : tagIds.toString();
    console.log("tagIds: ", tagIds);
    return { orgId, tagIds, callType, channel, startDateTime, endDateTime };
}