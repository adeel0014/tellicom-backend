const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;
const moment = require('rds/node_modules/moment')

exports.handler = async (event, context, callback) => {
    // TODO implement
    console.log({ event });
    let response = rds.response
    try {
        const reportObj = {
            startDateTime: event.startDateTime,
            endDateTime:event.endDateTime, 
            channel:event.channel,
            callType: event.callType, 
            agentIds: event.agentIds, 
            queueId:event.queueId, 
            limit:event.limit, 
            offset:event.offset, 
            source:event.source, 
            callback, 
            event};
        await downloadReport(event.UserId, response, reportObj);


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
        e.HoldTime = convertSecIntoDayTime(e.HoldTime);
        e.TalkTime = convertSecIntoDayTime(e.TalkTime);
    });
    getRequiredDataFromArray = getRequiredDataFromArray.sort((a, b) => a.StartTime - b.StartTime).map(item => {
        item.StartTime = moment(item.StartTime).format(dateFormat)
        if (item.StartTime === 'Invalid date') {
            item.StartTime = ''
        }
        return item
    });
    console.log({ getRequiredDataFromArray });
    return getRequiredDataFromArray;
}

/* Convert Data to CSV*/
async function convertDataToCsv(conversionData) {

    try {
        const csvFields = [
            "InitiationMethod",
            "Start Time",
            "Duration",
            "Contact Number",
            "Agent",
            "Queue",
            "Talk Time",
            "Hold Time",
            "Called Number",
            "Wrapup",
            "Tag",
            "Notes"
        ];
        const transformedData = new JsonToCsvParser({ csvFields });
        console.log({ transformedData })
        const csvData = transformedData.parse(conversionData);
        console.log({ csvData })
        return csvData;
    }
    catch (error) {
        console.log({ error })
    }

}

/* Setting file name with time */
async function setFileNameOfCsv(getDateTime) {
    let extensionOfFile = '.csv';
    let reportName = 'contactDetailReport';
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

async function downloadReport(UserId, response, reportObj) {
    const {startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset, source, callback, event} = reportObj;
    console.log("download bit true");
    response.statusCode = 200;
    response.body = JSON.stringify({ status: 200, message: "Download started" });
    callback(null, response);
    console.log("after callback");
    let dateFormat = event["dateFormat"];
    console.log({ dateFormat })
    let timeZoneOffset = event["timeZoneOffset"];
    const connectionId = event["connectionId"];
    console.log({ connectionId });
    const dataObj = {startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset, source, callback};
    let getDataFromDb = await fetchingDataFromDb(UserId, response, dataObj);

    let conversionData = await conversionToTimeFormat(getDataFromDb, dateFormat, timeZoneOffset);
    console.log({ conversionData });


    let convertedData = await convertDataToCsv(conversionData);
    console.log({ convertedData });
    let getDateTimeForFileName = await setFileDateTime();
    console.log({ getDateTimeForFileName });
    let fileName = await setFileNameOfCsv(getDateTimeForFileName);
    console.log({ fileName });
    await uploadCsvToS3(fileName, convertedData);
    let getPresignedUrl = await rds.preSignedURL(process.env.BucketName, fileName);
    await sendPresignedUrl(getPresignedUrl, connectionId);
}

async function fetchingDataFromDb(UserId, response, dataObj) {
    const {startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset, source, callback} = dataObj;
    console.log("in download function");
    try {
        let ContactAddress;
        let Contacts = [];
        /* Fetching Data from DB */
        let connectionWithDb = await rds.createConnectionwithDB(UserId, true, source);
        await rds.getTimezone(connectionWithDb)

        let callingStoredPrcedure = `CALL CONTACT_DETAILS(?,?,?,?,?,?,?,?)`;
        let field = [startDateTime, endDateTime, channel, callType, agentIds, queueId, limit, offset];
        let fetchContactDetail = await rds.getRecordFromRDS(connectionWithDb, callingStoredPrcedure, field);
        await rds.endConnection(connectionWithDb);
        console.log("fetchContactDetail: ", fetchContactDetail);
        for (const item of fetchContactDetail[0]) {
            if (item.Channel == 'FACEBOOK') {
                ContactAddress = item.DNIS
            }
            else {
                ContactAddress = item.ContactAddress
            }
            Contacts.push({
                InitiationMethod: item.InitiationMethod,
                StartTime: item.InitiationTimestamp,
                Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
                CallingNumber: ContactAddress,
                Agent: item.FirstName + " " + item.LastName,
                Queue: item.QueueName,
                TalkTime: item.AgentInteractionDuration,
                // Channel: item.Channel,
                HoldTime: item.CustomerHoldDuration,
                CalledNumber: item.DNIS,
                // Feedback: item.Score,
                Wrapup: item.WrapUpData != null ? item.WrapUpData: null,
                Tag: item.ContactTags != null ? item.ContactTags : null,
                Notes: item.ContactNotes == "" ? null : item.ContactNotes,


            });
        }
        console.log("Contacts: ",Contacts);
        return Contacts;
    }
    catch (err) {
        console.log({ err })
        response.statusCode = err.statusCode ? err.statusCode : 500;
        response.body = JSON.stringify(err);
        console.log({ response });
        callback(null, response);
    }
}
