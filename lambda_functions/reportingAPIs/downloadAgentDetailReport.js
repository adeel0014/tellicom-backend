const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;
const moment = require('rds/node_modules/moment');

exports.handler = async (event, context, callback) => {
    console.log({ event });
    let response = rds.response;
    try {
        let conDB = await rds.createConnectionwithDB(event.UserId, true, event.source);
        let getAgentDetail = `CALL AgentDetail(?,?,?,?,?,?,?);`;
        let field = [event.startDate, event.endDate, event.agentIds, event.queueIds, event.callType, event.fetchingOffSetAndLimit.pLimit, event.fetchingOffSetAndLimit.pOffset]

        let result = await rds.getRecordFromRDS(conDB, getAgentDetail, field);
        console.log("AgentStateDetailResult", result[1]);
        await rds.endConnection(conDB);
        await downloadReport(event.UserId, event.source, response, callback, event, result);

        /* code */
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

    /* code */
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
async function conversionToTimeFormat(getNecessaryData, dateFormat, timeZoneOffset) {
    console.log({ getNecessaryDataCheck: getNecessaryData })
    getNecessaryData.forEach(e => {
        e.Duration = convertSecIntoDayTime(e.Duration);
        e.TalkTime = convertSecIntoDayTime(e.TalkTime);
        e.WorkTime = convertSecIntoDayTime(e.WorkTime);
        e.HoldTime = convertSecIntoDayTime(e.HoldTime);

    });

    getNecessaryData = getNecessaryData.sort((a, b) => new Date(a.CallStartTime) - new Date(b.CallStartTime)).map(item => {
        item.CallStartTime = moment(item.CallStartTime).format(dateFormat + ' HH:mm:ss');
        item.CallEndTime = moment(item.CallEndTime).format(dateFormat + ' HH:mm:ss');
        if (item.CallStartTime === 'Invalid date') {
            item.CallStartTime = '-'
        }
        if (item.CallEndTime === 'Invalid date') {
            item.CallEndTime = '-'
        }
        return item
    });
    console.log({ getNecessaryData });
    return getNecessaryData;
}

/* Convert Data to CSV*/
async function convertDataToCsv(conversionData) {
    const csvFields = [
        "AgentName",
        "AgentUsername",
        "CallStartTime",
        "CallEndTime",
        "Duration",
        "CalledNumber",
        "CallingNumber",
        "CallRoutedQueue",
        "TalkTime",
        "WorkTime",
        "HoldTime",
        "CallType",
        "WrapUp",
        "Tag",
        "ContactNotes",
    ];
    const transformedData = new JsonToCsvParser({ csvFields });
    const csvData = transformedData.parse(conversionData);
    return csvData;
}

/* Setting file name with time */
async function setFileNameOfCsv(getDateTime) {
    let extensionOfFile = '.csv';
    let reportName = 'AgentDetailReport';
    reportName = reportName + getDateTime + extensionOfFile;
    console.log({ reportName });
    return reportName;
}

async function sendPresignedUrl(getPresignedUrl, connectionId) {
    const domainName = process.env.DomainName;
    const stage = process.env.stage;
    const webSocketClient = createWebSocketClient(domainName, stage);
    console.log({ webSocketClient });
    let Send = await send(webSocketClient, connectionId, JSON.stringify({ presignedUrl: getPresignedUrl }));
    console.log({ Send });
}

async function downloadReport(UserId, source, response, callback, event, result) {
    let dateFormat = event["dateFormat"];
    let timeZoneOffset = event["timeZoneOffset"];
    const connectionId = event["connectionId"];
    let getNecessaryData = await fetchingDataFromDb(result);
    let conversionData = await conversionToTimeFormat(getNecessaryData, dateFormat, timeZoneOffset);
    let convertedData = await convertDataToCsv(conversionData);
    let getDateTimeForFileName = await setFileDateTime();
    let fileName = await setFileNameOfCsv(getDateTimeForFileName);
    await uploadCsvToS3(fileName, convertedData);

    let getPresignedUrl = await rds.preSignedURL(process.env.BucketName, fileName);
    await sendPresignedUrl(getPresignedUrl, connectionId);
}


function extractFieldValue(fieldData, index) {
    const fieldPart = fieldData[index]?.split(':')[1];
    if (!fieldPart) return null;
    const trimmed = fieldPart.trim();
    return trimmed.substr(1, trimmed.length - 2);
}

function parseCommaSeparatedData(dataString) {
    if (!dataString) return [];
    const parts = dataString.split(',');
    const items = [];
    
    for (let i = 0; i < parts.length; i += 2) {
        const id = parts[i]?.split(':')[1]?.trim() || null;
        const name = extractFieldValue(parts, i + 1);
        items.push({ id, name });
    }
    
    return items;
}

function convertItemsToString(items) {
    return items.map(item => item.name).join(', ');
}

function buildReportItem(item, wrapupString, tagString) {
    return {
        AgentName: item.AgentName,
        AgentUsername: item.AgentUsername,
        CallStartTime: item.CallStartTime,
        CallEndTime: item.CallEndTime,
        Duration: item.Duration,
        CalledNumber: item.CalledNumber,
        CallingNumber: item.CallingNumber,
        CallRoutedQueue: item.CallRoutedQueue,
        TalkTime: item.TalkTime,
        WorkTime: item.WorkTime,
        HoldTime: item.HoldTime,
        CallType: item.CallType,
        WrapUp: wrapupString,
        Tag: tagString,
        ContactNotes: item.ContactNotes
    };
}

function processResultItem(item) {
    const wrapups = parseCommaSeparatedData(item.WrapUpData);
    const tags = parseCommaSeparatedData(item.ContactTags);
    const wrapupString = convertItemsToString(wrapups);
    const tagString = convertItemsToString(tags);
    return buildReportItem(item, wrapupString, tagString);
}

async function fetchingDataFromDb(result) {
    try {
        if (result.length === 0) return [];

        const body = result[1].map(processResultItem);
        console.log("obj body: ", body);
        return body;
    } catch (error) {
        console.error("Error fetching data from DB:", error);
        throw error;
    }
}
