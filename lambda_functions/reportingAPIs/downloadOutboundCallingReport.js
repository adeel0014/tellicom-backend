const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;
const moment = require('rds/node_modules/moment')

exports.handler = async (event, context, callback, ) => {
    // TODO implement
    console.log({ event });
    let response = rds.response
    try {
        /* code */
        await downloadReport(event, response, callback);


    }
    catch (error) {
        console.log("ERROR IN CATCH", JSON.stringify(error));
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};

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


/* Setting time for file name */
async function setFileDateTime() {
    let today = new Date();
    let date = today.getDate() + '' + (today.getMonth() + 1) + '' + today.getFullYear();
    let time = (today.getHours() < 10 ? '0' + today.getHours() : today.getHours()) + '' + (today.getMinutes() < 10 ? '0' + today.getMinutes() : today.getMinutes()) + '' + (today.getSeconds() < 10 ? '0' + today.getSeconds() : today.getSeconds());
    let dateTime = date + '' + time;
    console.log({ dateTime });
    return dateTime;
}

/* Conversions For  seconds to hh:mm:ss for report*/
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

/* Uploading CSV file to S3 bucket */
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
    const sendCsvToBucket = await client.send(command);
    console.log({ sendCsvToBucket })
    return true;
}

/* Conversion of report*/
async function conversionToTimeFormat(getRequiredDataFromArray, dateFormat, timeZoneOffset) {
    dateFormat = dateFormat.toUpperCase();
    dateFormat += ' HH:mm:ss';
    console.log({ dateFormat });
    console.log({ getRequiredDataFromArray })
    getRequiredDataFromArray.forEach(e => {
        e.Duration = convertSecIntoDayTime(e.Duration);

    });
    getRequiredDataFromArray = getRequiredDataFromArray.sort((a, b) => a.CallDateTime - b.CallDateTime).map(item => {
        item.CallDateTime = moment(item.CallDateTime).format(dateFormat)
        if (item.CallDateTime === 'Invalid date') {
            item.CallDateTime = ''
        }
        return item;
    });



    console.log({ getRequiredDataFromArray });
    return getRequiredDataFromArray;
}

/* Convert Data to CSV*/
async function convertDataToCsv(conversionData) {
    try {
        const csvFields = [
            "Call Dete Time",
            "Duration",
            "Organization",
            "Customer Number",
            "DNIS",
            "Agent Name",
            "Wrapup",
            "Tag",
            "Notes",
        ];
        const transformedData = new JsonToCsvParser({ csvFields });
        console.log({ transformedData })
        const csvData = transformedData.parse(conversionData);
        console.log({ csvData })
        return csvData;

    }
    catch (error) {
        console.log("ERROR IN CATCH", JSON.stringify(error));
    }

}

/* Setting file name with time */
async function setFileNameOfCsv(getDateTime) {
    const extensionOfFile = '.csv';
    let reportName = 'ManualOutboundCallingReport';
    reportName = reportName + getDateTime + extensionOfFile;
    console.log({ reportName });
    return reportName;
}

async function sendPresignedUrl(getPresignedUrl, connectionId) {
    const domainName = process.env.DomainName;
    const stage = process.env.stage;
    const webSocketClient = createWebSocketClient(domainName, stage);
    console.log({ webSocketClient });
    const Send = await send(webSocketClient, connectionId, JSON.stringify({ presignedUrl: getPresignedUrl }));
    console.log({ Send });
}

async function downloadReport(event, response, callback) {
    console.log("download bit true");
    response.statusCode = 200;
    response.body = JSON.stringify({ status: 200, message: "Download started" });
    callback(null, response);
    console.log("after callback");
    const dateFormat = event["dateFormat"];
    console.log({ dateFormat })
    const connectionId = event["connectionId"];
    console.log({ connectionId });
    const getDataFromDb = await getRecordForManualOutbound(event.userid, event.source, event.startDateTime, event.endDateTime, event.orgId, event.agentId, event.fetchingOffSetAndLimit);
    const arrayOfContacts = arrayManipulation(getDataFromDb);
    const conversionData = await conversionToTimeFormat(arrayOfContacts, dateFormat);
    console.log({ conversionData });

    const convertedData = await convertDataToCsv(conversionData);
    console.log({ convertedData });
    const getDateTimeForFileName = await setFileDateTime();
    console.log({ getDateTimeForFileName });
    const fileName = await setFileNameOfCsv(getDateTimeForFileName);
    console.log({ fileName });
    await uploadCsvToS3(fileName, convertedData);
    
    const getPresignedUrl = await rds.preSignedURL(process.env.BucketName, fileName);
    await sendPresignedUrl(getPresignedUrl, connectionId);
}
async function getRecordForManualOutbound(userid, source, startDateTime, endDateTime, orgId, agentId, fetchingOffSetAndLimit) {
    const conDB = await rds.createConnectionwithDB(userid, true, source);
    let sql = `SELECT
    cd.InitiationTimestamp,
    cd.AgentInteractionDuration,
    cd.LongestHoldDuration,
    cd.ContactId,
    cd.ACW,
    cd.ContactAddress,
    cd.DNIS,
    cd.UserId,
    cd.InitiationMethod,
    cd.OrganizationId,
    Org.Name,
    u.UserName,
        (SELECT
            CONCAT(GROUP_CONCAT(w.Name))
        FROM
            Wrapup_Codes w
                LEFT OUTER JOIN
            Contact_Wrapup c ON c.WrapupId = w.WrapupId
        WHERE
            c.ContactId = cd.ContactId
        GROUP BY c.ContactId) AS WrapUpData,
    (SELECT
            CONCAT(GROUP_CONCAT(t.Name))
        FROM
            Tag t
                LEFT OUTER JOIN
            Contact_Tag c ON c.TagId = t.TagId
        WHERE
            c.ContactId = cd.ContactId
        GROUP BY c.ContactId) AS ContactTags,
    (SELECT
            Description
        FROM
            Contact_Notes CN
        WHERE
            CN.ContactId = cd.ContactId
        ORDER BY IFNULL(UpdatedDate, CreatedDate) DESC
        LIMIT 1) ContactNotes
    FROM Organization Org 
    RIGHT JOIN Reporting_Call_Detail cd on Org.Id = cd.OrganizationId AND FIND_IN_SET(cd.OrganizationId, COALESCE(?,cd.OrganizationId))
    INNER JOIN Users u ON cd.UserId = u.UserId
    WHERE cd.InitiationMethod = 'OUTBOUND' AND cd.Channel = 'VOICE'  AND cd.InitiationTimestamp BETWEEN ? AND ?
    AND FIND_IN_SET(cd.UserId, COALESCE(?,cd.UserId))
    limit ? offset ?`;

    console.log("Query : ", sql);

    const field = [orgId, startDateTime, endDateTime, agentId, Number(fetchingOffSetAndLimit.limit), Number(fetchingOffSetAndLimit.offSet)];
    let result = await rds.getRecordFromRDS(conDB, sql, field);
    console.log({ result });


    await rds.endConnection(conDB);
    return result;
}


function arrayManipulation(result) {
    let Contacts = [];
    Contacts = result.map(item => ({
        CallDateTime: item.InitiationTimestamp,
        Duration: item.AgentInteractionDuration + item.LongestHoldDuration + item.ACW,
        Organization: item.Name,
        CustomerNumber: item.ContactAddress,
        DNIS: item.DNIS,
        AgentName: item.UserName,
        Wrapup: item.WrapUpData !== null ? item.WrapUpData : null,
        Tag: item.ContactTags !== null ? item.ContactTags : null,
        Notes: item.ContactNotes === "" ? null : item.ContactNotes,


    }));
    return Contacts;
}