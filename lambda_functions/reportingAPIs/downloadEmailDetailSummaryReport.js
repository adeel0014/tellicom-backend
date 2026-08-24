const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;

exports.handler = async (event, context, callback) => {
    console.log({ event });
    let response = rds.response;

    try {
        /* code */
        let resultFromDB = await getDataFromDB(event?.UserId, event?.fetchingOffSetAndLimit?.limit, event?.fetchingOffSetAndLimit?.offset, event.username, event.startTime, event.endTime, event.callType);
        await downloadReport(event, resultFromDB);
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

function convertSecondsToHHMMSS(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;

    const formattedHours = String(hours).padStart(2, '0');
    const formattedMinutes = String(minutes).padStart(2, '0');
    const formattedSeconds = String(remainingSeconds).padStart(2, '0');

    return `${formattedHours}:${formattedMinutes}:${formattedSeconds}`;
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
    await client.send(command);
    return true;
}

/* Conversion of report*/
async function conversionToTimeFormat(getNecessaryData, dateFormat) {
    console.log({ dateFormat });

    getNecessaryData.forEach(e => {
        e.Duration = convertSecondsToHHMMSS(e.Duration);
    });
    console.log("in conversion to time format: ", getNecessaryData);
    getNecessaryData = getNecessaryData.sort((a, b) => new Date(a.Login) - new Date(b.Login)).map(item => {
        if (item.Login === 'Invalid date') {
            item.Login = ''
        }
        if (item.Logout === 'Invalid date') {
            item.Logout = ''
        }
        return item
    });
    return getNecessaryData;
}

/* Convert Data to CSV*/
async function convertDataToCsv(conversionData) {
    const csvFields = [
        "Username",
        "Login",
        "Logout",
        "Duration"
    ];
    const transformedData = new JsonToCsvParser({ csvFields });
    const csvData = transformedData.parse(conversionData);
    return csvData;
}

/* Setting file name with time */
async function setFileNameOfCsv(getDateTime) {
    let extensionOfFile = '.csv';
    let reportName = "EmailDetailSummaryReportByThreads";
    reportName = reportName + getDateTime + extensionOfFile;
    console.log({ reportName });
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

async function downloadReport(event, result) {
    let dateFormat = event.dateFormat;
    let connectionId = event.connectionId;
    let getNecessaryData = await dataManipulation(result);
    console.log("getNecessaryData::::: ", getNecessaryData)

    let conversionData = await conversionToTimeFormat(getNecessaryData, dateFormat);

    let convertedData = await convertDataToCsv(conversionData);
    let getDateTimeForFileName = await setFileDateTime();
    let fileName = await setFileNameOfCsv(getDateTimeForFileName);

    await uploadCsvToS3(fileName, convertedData);

    let getPresignedUrl = await rds.preSignedURL(process.env.BucketName, fileName);
    await sendPresignedUrl(getPresignedUrl, connectionId);
}

async function dataManipulation(result) {
    let Contacts = []
    console.log("in data manipulation::::",result);
    for (const item of result) {
        if (item['IsActive'] == 0) {
            item['IsActive'] = 'Yes'
            console.log("in 0::::");
        }
        if (item['IsActive'] == 1) {
            item['IsActive'] = 'No'
            console.log("in 1::::");
        }
        Contacts.push({
            CustomerEmail: item.FromEmail,
            OrganizationEmail: item.ToEmail,
            Subject: item.subject,
            StartTime: item.FirstActivityTimestamp,
            Resolved: item.IsActive,
            InitiationMethod: item.InitiationMethod,
            NoOfEmails: item.TotalActivities,
            Duration: item.ActivityDurationInSeconds
        });
    }
    console.log("contacts::: ",Contacts);
    return Contacts;
}

async function getDataFromDB(userId, limit, offset, username, startTime, endTime, callType) {
    try {
        let conDB = await rds.createConnectionwithDB(userId, true);
        let SQL = `SELECT 
        et.*,
        COUNT(a.ActivityID) AS TotalActivities,
        MIN(a.ActivityTime) AS FirstActivityTimestamp,
        MAX(a.ActivityTime) AS LastActivityTimestamp,
        TIMESTAMPDIFF(SECOND, MIN(a.ActivityTime), MAX(a.ActivityTime)) AS ActivityDurationInSeconds
    FROM 
        Email_Thread et
    LEFT JOIN 
        Email_Activity a ON et.ThreadID = a.ThreadID
    WHERE 
    a.AgentName = ?
        AND 
        et.DateTime BETWEEN ? AND ?
        AND FIND_IN_SET(et.InitiationMethod, IFNULL(?,et.InitiationMethod))
    GROUP BY 
        et.ThreadID, et.DateTime
    ORDER BY 
        et.DateTime DESC
    LIMIT ? OFFSET ?;`;

        console.log({ SQL });
        let result = await rds.getRecordFromRDS(conDB, SQL, [username, startTime, endTime, callType, limit, offset]);
        console.log("result", JSON.stringify(result));
        return result;
    }
    catch (e) {
        console.log({ e });
    }


}