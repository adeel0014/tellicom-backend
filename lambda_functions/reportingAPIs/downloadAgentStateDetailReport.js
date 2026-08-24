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


function convertSecIntoTime(timestamp) {
    console.log("timestamp: ",timestamp);
        if (timestamp < 0)
        {
            timestamp = 0;
        }
        let hours = (Math.floor(timestamp / 60 / 60)).toFixed(0);
            console.log("hours: ",hours);
        let minutes = (Math.floor(timestamp / 60) - hours * 60).toFixed(0);
            console.log("minutes: ",minutes);
        let seconds = (timestamp % 60).toFixed(0);
            console.log("seconds: ",seconds);
        return (
            add_zero(hours) +
            ":" +
            add_zero(minutes) +
            ":" +
            add_zero(seconds)
        );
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
        e.Duration = convertSecIntoTime(e.Duration);

    });
    console.log("duration: ",getRequiredDataFromArray);
    getRequiredDataFromArray = getRequiredDataFromArray.sort((a, b) => a.EventTimeStamp - b.EventTimeStamp).map(item => {
        item.EventTimeStamp = moment(item.EventTimeStamp).format(dateFormat)
        if (item.EventTimeStamp === 'Invalid date') {
            item.EventTimeStamp = ''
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
            "AgentName",
            "EventTimeStamp",
            "AgentState",
            "Duration",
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
    let reportName = 'agentStateDetailReport';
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
    const getDataFromDb = await getAgentStateDetail(event.agentId, event.startDate, event.endDate, event.userid, event.source, event.limit, event.offset);

    const conversionData = await conversionToTimeFormat(getDataFromDb, dateFormat);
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

async function getAgentStateDetail(agentId, startDate, endDate, userid, source, limit, offset) {
    try {
        const queryToFetchDetails = `SELECT
  EventId,
  AgentName,
  EventTimeStamp,
  AgentState,
  FirstName,
  LastName,
  COALESCE(AgentContactState, 'N/A') AS AgentContactState,
  ABS(TIMESTAMPDIFF(SECOND, EventTimeStamp, NextEventTimeStamp)) AS Duration
FROM (SELECT
    ued1.EventId,
    ued1.Username AS AgentName,
    ued1.EventTimeStamp,
    ued1.CurrentState AS AgentState,
    u.FirstName,
    u.LastName,
    ued1.CurrentContactState AS AgentContactState,
    LEAD(ued1.EventTimeStamp) OVER (PARTITION BY ued1.UserId
    ORDER BY ued1.EventTimeStamp) AS NextEventTimeStamp
  FROM Reporting_User_Event_Detail ued1
    INNER JOIN Users u
      ON u.UserId = ued1.UserId
  WHERE ued1.UserId = ?
  AND ued1.EventTimeStamp BETWEEN ? AND ?
  GROUP BY ued1.EventTimeStamp,
           ued1.Username,
           ued1.CurrentState,
           ued1.CurrentContactState) AS subquery
ORDER BY EventTimeStamp
LIMIT ? OFFSET ?`;
        const conDB = await rds.createConnectionwithDB(userid, true, source);
        const recordsOfAgentStateDetail = await rds.getRecordFromRDS(conDB, queryToFetchDetails, [agentId, startDate, endDate, limit, offset]);
        await rds.endConnection(conDB);
        console.log("AgentStateDetailResult", recordsOfAgentStateDetail);
        const detailOfAgent = recordsOfAgentStateDetail.map(item => ({
            AgentName: item.FirstName + ' ' + item.LastName,
            EventTimeStamp: item.EventTimeStamp,
            AgentState: item.AgentState,
            AgentContactState: item.AgentContactState == 'null' ? '-': capitalizeFirstLetter(item.AgentContactState),
            Duration: item.Duration
        }));



        return detailOfAgent;
    }
    catch (error) {
        console.log("error in getAgentStateDetail()", JSON.stringify(error));

    }

}


function capitalizeFirstLetter(word) {
    if (word === "N/A") {
      return word;
    } else {
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
  }