const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const rds = require('rds');
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;
const moment = require('rds/node_modules/moment')

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    let response = rds.response;
    try {
        let conDB = await rds.createConnectionwithDB(event.userid, true, event.source);

        await downloadReport(response, conDB, event)


    }
    catch (error) {
        console.log("ERROR IN CATCH", JSON.stringify(error));
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }

}


async function send(client, connectionID, message) {
    const postParams = {
        Data: Buffer.from(message),
        ConnectionId: connectionID
    };
    console.log({ postParams });
    const command = new PostToConnectionCommand(postParams);
    return await client.send(command);
};
const createWebSocketClient = (domainName, stage) => {
    const endpoint = `https://${domainName}/${stage}`;
    return new ApiGatewayManagementApiClient({
        endpoint
    });
};

async function uploadCsvToS3(reportName, csv) {
    const command = new PutObjectCommand({
        Bucket: process.env.BucketName,
        Key: 'Reports/' + reportName,
        Body: csv,
        ContentType: 'application/octet-stream',
        Tagging: 'temp_report=',
        CacheControl: 'public, max-age=86400'
    });
    const client = new S3Client();
    await client.send(command);
    return true;
}

async function conversionToTimeFormat(finalArrayOfData, dateFormat, timeZoneOffset) {

    try {
        console.log("finalArrayOfData array: ", JSON.stringify(finalArrayOfData));
        dateFormat = dateFormat.toUpperCase();
        dateFormat += ' HH:mm:ss';
        console.log({ dateFormat });
        for (const index in finalArrayOfData) {
            for (const obj of finalArrayOfData[index]) {
                obj.Duration = convertSecIntoDayTime(obj.Duration);
                obj.StartTime = moment(obj.StartTime).format(dateFormat)
            }

        }
        console.log("after conversion:  ", JSON.stringify(finalArrayOfData));

        let array = Object.keys(finalArrayOfData);
        for (const item1 of array) {
            finalArrayOfData[item1] = finalArrayOfData[item1].sort((a, b) => {
                const [dayA, monthA, yearA, hourA, minuteA, secondA] = a.StartTime.split(/[- :]/);
                const [dayB, monthB, yearB, hourB, minuteB, secondB] = b.StartTime.split(/[- :]/);
                const dateA = new Date(yearA, monthA - 1, dayA, hourA, minuteA, secondA);
                const dateB = new Date(yearB, monthB - 1, dayB, hourB, minuteB, secondB);
                return dateA - dateB;
            });
        }





        console.log("in conversion to time format: ", finalArrayOfData);
        return finalArrayOfData;
    }
    catch (err) {
        console.log({ err });
    }

}

/* Convert Data to CSV*/
async function convertDataToCsv(conversionData) {
    const csvFields = [
        "StartTime",
        "Duration",
        "Phone",
        "Queue",
        "NPSscore",
        "AgentName",
        "Wrapup",
        "Tag",
        "Note"

    ];
    const transformedData = new JsonToCsvParser({ csvFields });
    const csvData = transformedData.parse(conversionData);
    return csvData;
}

/* Setting file name with time */
async function setFileNameOfCsv(getDateTime) {
    let extensionOfFile = '.csv';
    let reportName = "TagDetailReport";
    reportName = reportName + getDateTime + extensionOfFile;
    return reportName;
}

async function sendPresignedUrl(getPresignedUrl, connectionId) {
    try {
        /* code */
        const domainName = process.env.DomainName;
        const stage = process.env.stage;
        const webSocketClient = createWebSocketClient(domainName, stage);
        let Send = await send(webSocketClient, connectionId, JSON.stringify({ presignedUrl: getPresignedUrl }));
        console.log({ Send });
    }
    catch (e) {
        console.log({ e })
    }

}

function convertSecIntoDayTime(timestamp) {
    let days = Math.floor(timestamp / (3600 * 24));
    let hours = Math.floor(timestamp % (3600 * 24) / 3600);
    let minutes = Math.floor(timestamp % 3600 / 60);
    let seconds = Math.floor(timestamp % 60);
    if (days == 0) {
        return add_zero(hours) + ':' + add_zero(minutes) + ':' + add_zero(seconds);
    }
    else if (days == 1) {
        return days + ' Day ' + add_zero(hours) + ':' + add_zero(minutes) + ':' + add_zero(seconds);
    }
    return days + ' Days ' + add_zero(hours) + ':' + add_zero(minutes) + ':' + add_zero(seconds);
}

function add_zero(your_number) {
    let num = '' + your_number;
    if (your_number < 10) {
        num = '0' + num;
    }
    return num;
}

async function fetchingDataFromDb(conDB, dataObj) {
    const {orgId, startDateTime, endDateTime, callType, channel, tagId, fetchingOffSetAndLimit} = dataObj;
    let queueQuery = `SELECT DISTINCT Name,TagId  from Tag WHERE FIND_IN_SET(TagId, ifnull(?,TagId))`;
    let sql, field;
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
    }
    let tag = await rds.getRecordFromRDS(conDB, queueQuery, [tagId]);
    console.log("tag in fetchingDataFromDb function : ", tag);
    let result = await rds.getRecordFromRDS(conDB, sql, field);
    console.log("result in fetchingDataFromDb function : ", result);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    return { tag, result };
}


async function arrayManipulation(tag, result, response) {
    let Tag = {};
    if (tag.length > 0) {
        await tag.forEach((t) => {
            if (Tag[t.Name] == undefined) {
                Tag[t.Name] = [];
            }
        });
        console.log("Tag", Tag);
        if (result.length > 0) {
            result.forEach((item) => {
                let tags_array = item.ContactTags ? item.ContactTags.split(",") : [];
                console.log({ tags_array });

                let uniqueTagsArray = tags_array.filter((tag, index) => tags_array.indexOf(tag) === index);
                console.log({ uniqueTagsArray });

                uniqueTagsArray.forEach((tag) => {
                    if (Tag[tag] && Tag[tag] !== "null") {
                        Tag[tag].push({
                            StartTime: item.InitiationTimestamp,
                            Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
                            Phone: item.ContactAddress,
                            InitiationMethod: item.InitiationMethod,
                            Channel: item.Channel,
                            Queue: item.QueueName,
                            Nps: item.Score,
                            AgentName: `${item.FirstName} ${item.LastName}`,
                            Wrapup: item.WrapUpData ? item.WrapUpData : null,
                            Tag: tags_array.toString(),
                            Notes: item.ContactNotes,
                        });
                    }
                });
            });
            return Tag;

        }
        else {
            response.statusCode = 404;
            response.body = JSON.stringify({ message: "No Data Found" });
        }

    }

}

async function setFileDateTime() {
    let today = new Date();
    let date = today.getDate() + '' + today.getMonth() + 1 + '' + today.getFullYear();
    let time = (today.getHours() < 10 ? '0' + today.getHours() : today.getHours()) + '' + (today.getMinutes() < 10 ? '0' + today.getMinutes() : today.getMinutes()) + '' + (today.getSeconds() < 10 ? '0' + today.getSeconds() : today.getSeconds());
    let dateTime = date + '' + time;
    console.log({ dateTime });
    return dateTime;
}


async function downloadReport(response, conDB, event) {

    console.log("event: ", event);
    const dataObj = {
        orgId: event.orgId, 
        startDateTime: event.startDateTime, 
        endDateTime: event.endDateTime, 
        callType: event.callType, 
        channel: event.channel, 
        tagId: event.tagId, 
        fetchingOffSetAndLimit: event.fetchingOffSetAndLimit};
    let { tag, result } = await fetchingDataFromDb(conDB, dataObj);
    const finalArrayOfData = await arrayManipulation(tag, result, response);
    let conversionData = await conversionToTimeFormat(finalArrayOfData, event.dateFormat, event.timeZoneOffset)
    conversionData = conversionData[Object.keys(conversionData)];
    console.log("for csv : ", conversionData);
    const convertedData = await convertDataToCsv(conversionData);
    console.log({ convertedData });
    const getDateTimeForFileName = await setFileDateTime();
    console.log({ getDateTimeForFileName });

    const fileName = await setFileNameOfCsv(getDateTimeForFileName);
    console.log({ fileName });
    await uploadCsvToS3(fileName, convertedData);

    const getPresignedUrl = await rds.preSignedURL(process.env.BucketName, fileName);
    await sendPresignedUrl(getPresignedUrl, event.connectionId);
}
