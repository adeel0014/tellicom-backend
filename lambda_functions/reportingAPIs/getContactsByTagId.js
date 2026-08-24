const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const lambda = new LambdaClient();
const rds = require("rds");

function initializeTagStructure(tags) {
    const Tag = {};
    tags.forEach((t) => {
        if (Tag[t.Name] === undefined) {
            Tag[t.Name] = [];
        }
    });
    return Tag;
}

function buildContactItem(item) {
    return {
        StartTime: item.InitiationTimestamp,
        Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
        Phone: item.ContactAddress,
        InitiationMethod: item.InitiationMethod,
        Channel: item.Channel,
        Queue: item.QueueName,
        Nps: item.Score,
        AgentName: `${item.FirstName} ${item.LastName}`,
        Wrapup: item.WrapUpData ? item.WrapUpData.split(",") : null,
        Tag: item.ContactTags ? item.ContactTags.split(",") : [],
        Notes: item.ContactNotes,
    };
}

function aggregateContactsByTag(result, Tag) {
    result.forEach((item) => {
        const tags_array = item.ContactTags ? item.ContactTags.split(",") : [];
        const uniqueTagsArray = tags_array.filter((tag, index) => tags_array.indexOf(tag) === index);
        console.log({ uniqueTagsArray });
        
        uniqueTagsArray.forEach((tag) => {
            if (Tag[tag] && Tag[tag] !== "null") {
                Tag[tag].push(buildContactItem(item));
            }
        });
    });
}

async function triggerDownloadLambda(params) {
    const payload = {
        dateFormat: params.dateFormat,
        source: params.source,
        connectionId: params.connectionId,
        userid: params.userid,
        startDateTime: params.startDateTime,
        endDateTime: params.endDateTime,
        callType: params.callType,
        channel: params.channel,
        orgId: params.orgId,
        tagId: params.tagId,
        fetchingOffSetAndLimit: params.fetchingOffSetAndLimit
    };
    
    const command = new InvokeCommand({
        FunctionName: process.env.DownloadTagDetail,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(payload))
    });
    
    await lambda.send(command);
    console.log("download bit true");
}

async function processTagData(userid, source, dataObj) {
    const conDB = await rds.createConnectionwithDB(userid, true, source);
    const { tag, result, countForPagination } = await fetchingDataFromDb(conDB, dataObj);
    console.log("resultset received: ", result);
    
    if (tag.length === 0) return null;
    
    const Tag = initializeTagStructure(tag);
    console.log("Tag", Tag);
    
    if (result.length === 0) return { isEmpty: true };
    
    aggregateContactsByTag(result, Tag);
    console.log("count: ", countForPagination);
    
    return {
        Tag,
        count: countForPagination[0] ? countForPagination[0]['Count'] : 0
    };
}

function createResponse(statusCode, body) {
    const response = rds.response;
    response.statusCode = statusCode;
    response.body = JSON.stringify(body);
    return response;
}

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    const { userid, source } = event.headers;
    let response = rds.response;
    
    try {
        const body = JSON.parse(event.body);
        const { startDateTime, endDateTime, callType, channel, orgId, tagId } = payloadExtract(body);
        const fetchingOffSetAndLimit = setOffSetAndLimit(body);
        
        if (body["downloadBit"] === true) {
            console.log("in download bit function: ");
            await triggerDownloadLambda({ dateFormat: body["dateFormat"], connectionId: body["connectionId"], userid, source, startDateTime, endDateTime, callType, channel, orgId, tagId, fetchingOffSetAndLimit });
            response = createResponse(200, { status: 200, message: "Download started" });
            return callback(null, response);
        }
        
        const dataObj = { orgId, startDateTime, endDateTime, callType, channel, tagId, fetchingOffSetAndLimit };
        const processedData = await processTagData(userid, source, dataObj);
        
        if (!processedData) {
            response = createResponse(404, { message: 'Invalid Tag ID' });
            return callback(null, response);
        }
        
        if (processedData.isEmpty) {
            response = createResponse(204, { message: 'No data found' });
            console.log("response: ", response.body);
            return callback(null, response);
        }
        
        const finalResponse = {
            statusCode: 200,
            Tag: processedData.Tag,
            count: processedData.count
        };
        response.body = JSON.stringify(finalResponse);
        console.log({ response });
        callback(null, response);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode || 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);
    }
};


async function fetchingDataFromDb(conDB, dataObj) {
    const {orgId, startDateTime, endDateTime, callType, channel, tagId, fetchingOffSetAndLimit} = dataObj;
    let sql;
    let count;
    let countFields;
    let field;
    let queueQuery = `SELECT DISTINCT Name,TagId  from Tag WHERE FIND_IN_SET(TagId, ifnull(?,TagId))`;
    if (orgId != null) {
        sql = `SELECT d.ContactAddress,d.InitiationTimestamp,d.Channel, 
d.InitiationMethod,
 d.CustomerHoldDuration, 
 d.ACW,
 d.ConnectedToAgentTimestamp,
 d.AgentInteractionDuration , 
 d.QueueName,
 d.WrapUpData, 
 d.Tag,
 (SELECT Description 
 FROM Contact_Notes CN
 WHERE CN.ContactId = d.ContactId
 Limit 1) ContactNotes, 
 u.FirstName,
 u.LastName,
 u.UserName,
 d.Feedback as Score,
 c.FirstName AS CustomerFirstName, 
 c.LastName AS CustomerLastName, 
 (SELECT GROUP_CONCAT(w.Name) FROM Wrapup_Codes w
 LEFT OUTER JOIN Contact_Wrapup c ON 
w.WrapupId = c.WrapupId
 WHERE c.ContactId=d.ContactId) AS WrapUpData,
 (SELECT GROUP_CONCAT(t.Name) FROM Tag t 
 LEFT OUTER JOIN Contact_Tag c ON c.
TagId = t.TagId 
 WHERE c.ContactId=d.ContactId
 GROUP BY c.ContactId) AS ContactTags
 FROM Reporting_Call_Detail d
 inner JOIN Users u ON d.UserID = u.UserID
 AND d.InitiationTimestamp between ? AND ?
 AND FIND_IN_SET(d.InitiationMethod, IFNULL(?,d.InitiationMethod))
 AND FIND_IN_SET(d.Channel, IFNULL(?,d.Channel))
 AND EXISTS (SELECT 1 FROM Contact_Tag CT Where CT.ContactId = d.ContactId AND FIND_IN_SET(CT.TagId, ifnull(?,CT.TagId)))
 LEFT OUTER JOIN Customer_Detail c ON d.ContactAddress = c.PrimaryPhone
 LEFT OUTER JOIN Reporting_Call_Detail Callback_detail ON Callback_detail.ContactId = d.InitialContactId AND d.InitiationMethod = 'CALLBACK' 
  AND ( EXISTS (SELECT 1 FROM OrgnizationDDIs ODI WHERE ODI.DDI_Domains = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(ODI.OrgId, ifnull(?,ODI.OrgId))) 
         OR EXISTS (SELECT 1 FROM Organization_Email OE WHERE OE.UserName = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(OE.OrgId, ifnull(?,OE.OrgId)))
         OR EXISTS (SELECT 1 FROM Organization_Facebook F WHERE F.FacebookPageId = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(F.OrgId, ifnull(?,F.OrgId)))
         OR EXISTS (SELECT 1 FROM Organization_Whatsapp OW WHERE OW.WhatsappToNumber = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(OW.OrgId, ifnull(?,OW.OrgId))))
 limit ? offset ?`;

        field = [startDateTime, endDateTime, callType, channel, tagId, orgId, orgId, orgId, orgId, fetchingOffSetAndLimit.limit, fetchingOffSetAndLimit.offSet];

        count = `SELECT COUNT(d.ContactId) AS CountWithOrganization
 FROM Reporting_Call_Detail d
 inner JOIN Users u ON d.UserID = u.UserID
 AND d.InitiationTimestamp between ? AND ?
 AND FIND_IN_SET(d.InitiationMethod, IFNULL(?,d.InitiationMethod))
 AND FIND_IN_SET(d.Channel, IFNULL(?,d.Channel))
 AND EXISTS (SELECT 1 FROM Contact_Tag CT Where CT.ContactId = d.ContactId AND FIND_IN_SET(CT.TagId, ifnull(?,CT.TagId)))
 LEFT OUTER JOIN Customer_Detail c ON d.ContactAddress = c.PrimaryPhone
 LEFT OUTER JOIN Reporting_Call_Detail Callback_detail ON Callback_detail.ContactId = d.InitialContactId AND d.InitiationMethod = 'CALLBACK' 
  AND ( EXISTS (SELECT 1 FROM OrgnizationDDIs ODI WHERE ODI.DDI_Domains = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(ODI.OrgId, ifnull(?,ODI.OrgId))) 
         OR EXISTS (SELECT 1 FROM Organization_Email OE WHERE OE.UserName = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(OE.OrgId, ifnull(?,OE.OrgId)))
         OR EXISTS (SELECT 1 FROM Organization_Facebook F WHERE F.FacebookPageId = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(F.OrgId, ifnull(?,F.OrgId)))
         OR EXISTS (SELECT 1 FROM Organization_Whatsapp OW WHERE OW.WhatsappToNumber = ifnull(Callback_detail.DNIS,d.DNIS) AND FIND_IN_SET(OW.OrgId, ifnull(?,OW.OrgId))));`
        countFields = [startDateTime, endDateTime, callType, channel, tagId, orgId, orgId, orgId, orgId];


    }
    else {
        sql = `SELECT distinct d.ContactId, d.ContactAddress,d.InitiationTimestamp,d.Channel, d.InitiationMethod,
 d.CustomerHoldDuration,d.ACW, d.ConnectedToAgentTimestamp,
 d.AgentInteractionDuration , d.QueueName,
 d.WrapUpData,(SELECT Description FROM Contact_Notes CN
 WHERE CN.ContactId = d.ContactId
 ORDER BY CreatedDate ASC
 Limit 1) ContactNotes, 
 u.FirstName,
 u.LastName,
 u.UserName,
 d.Feedback as Score,
c.FirstName AS CustomerFirstName, 
c.LastName AS CustomerLastName, 
 (SELECT concat(GROUP_CONCAT(w.Name)) FROM Wrapup_Codes w
 INNER JOIN Contact_Wrapup c ON 
c.WrapupId = w.WrapupId 
 WHERE c.ContactId=d.ContactId
 GROUP BY c.ContactId) AS WrapUpData,
 (SELECT concat(GROUP_CONCAT(t.Name)) FROM Tag t 
 INNER JOIN Contact_Tag c ON c.TagId = t.TagId 
 WHERE c.ContactId=d.ContactId
 GROUP BY c.ContactId) AS ContactTags
 FROM Reporting_Call_Detail d
 inner JOIN Users u ON d.UserID = u.UserID
LEFT OUTER JOIN Customer_Detail c ON d.ContactAddress = c.PrimaryPhone
LEFT OUTER JOIN Reporting_Call_Detail Callback_detail ON Callback_detail.ContactId = d.InitialContactId AND d.InitiationMethod = 'CALLBACK'
 where d.InitiationTimestamp between ? AND  ?
  AND FIND_IN_SET(d.InitiationMethod, IFNULL( ?,d.InitiationMethod))
  AND FIND_IN_SET(d.Channel, IFNULL(?,d.Channel))
  AND EXISTS (SELECT 1 FROM Contact_Tag CT Where CT.ContactId = d.ContactId AND FIND_IN_SET(CT.TagId, ifnull(?,CT.TagId)))
  limit ? offset ?`;
        field = [startDateTime, endDateTime, callType, channel, tagId, fetchingOffSetAndLimit.limit, fetchingOffSetAndLimit.offSet];

        count = `SELECT count(d.ContactId) As Count
                 FROM Reporting_Call_Detail d
                INNER JOIN Users u ON d.UserID = u.UserID 
                LEFT OUTER JOIN Customer_Detail c ON d.ContactAddress = c.PrimaryPhone
                LEFT OUTER JOIN Reporting_Call_Detail Callback_detail ON Callback_detail.ContactId = d.InitialContactId AND d.InitiationMethod = 'CALLBACK'
                 where d.InitiationTimestamp between  ? AND  ?
                  AND FIND_IN_SET(d.InitiationMethod, IFNULL(?,d.InitiationMethod))
                  AND FIND_IN_SET(d.Channel, IFNULL(?,d.Channel))
                  AND EXISTS (SELECT 1 FROM Contact_Tag CT Where CT.ContactId = d.ContactId AND FIND_IN_SET(CT.TagId, ifnull(?,CT.TagId)))`;
        countFields =  [startDateTime, endDateTime, callType, channel, tagId];
    }
    const tag = await rds.getRecordFromRDS(conDB, queueQuery, [tagId]);
    console.log("query being run: ", sql);
    const result = await rds.getRecordFromRDS(conDB, sql, field);
    console.log({ result });
    const countForPagination = await rds.getRecordFromRDS(conDB, count, countFields);
    console.log({ countForPagination });


    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    return { tag, result, countForPagination };
}

function payloadExtract(event) {
    const startDateTime = event["startDateTime"] ? event["startDateTime"] : null;
    const endDateTime = event["endDateTime"] ? event["endDateTime"] : null;
    let callType = event['callType'];
    if (callType.includes("Inbound")) {
        callType = callType.concat("TRANSFER");
    }
    console.log({ callType });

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
    let tagId = event['tagId'];
    console.log({ tagId })
    return { startDateTime, endDateTime, callType, channel, orgId, tagId }
}

function setOffSetAndLimit(event) {
    let offSet;
    let limit;
    if (event["downloadBit"] && event["downloadBit"] === true) {
        limit = 80000
        offSet = 0;
    }
    else {
        offSet = event['offset'] ? event["offset"] : 0;
        limit = event['limit'] ? event["limit"] : 50;
    }
    return { limit, offSet }

}