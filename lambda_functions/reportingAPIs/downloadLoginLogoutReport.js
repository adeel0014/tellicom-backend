const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const rds = require("rds");
const JsonToCsvParser = require("rds/node_modules/json2csv").Parser;
const moment = require('rds/node_modules/moment');
const CryptoJS = require("rds/node_modules/crypto-js");
exports.handler = async (event, context, callback) => {
    console.log({ event });
    let response = rds.response;
    
    try {
        /* code */
        let resultFromDB = await getDataFromDB(event);
        await downloadReport( event, resultFromDB);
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
    await client.send(command);
    return true;
}

/* Conversion of report*/
async function conversionToTimeFormat(getNecessaryData, dateFormat) {
    console.log({ dateFormat });

    getNecessaryData.forEach(e => {
        e.Duration = convertSecIntoDayTime(e.Duration);
        let formattedLoginTime = moment(e.Login).format(dateFormat + ' HH:mm:ss');
        e.Login = formattedLoginTime;
        let formattedLogoutTime = moment(e.Logout).format(dateFormat + ' HH:mm:ss');
        e.Logout = formattedLogoutTime;
    });
    console.log("in conversion to time format: ", getNecessaryData);
    getNecessaryData = getNecessaryData.sort((a, b) => new Date(a.Login) - new Date(b.Login)).map(item => {
        if (item.Login === 'Invalid date') {
            item.Login = '';
        }
        if (item.Logout === 'Invalid date') {
            item.Logout = '';
        }
        return item;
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
    let reportName = "AgentLoginLogoutDetailReport";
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
        console.log({ e });
    }

}

async function downloadReport(event, result) {
    let dateFormat = event.dateFormat;
    let connectionId = event.connectionId;
    const timezone = event.timezone;
    let getNecessaryData = await dataManipulation(result, timezone);
    console.log({ getNecessaryData });

    let conversionData = await conversionToTimeFormat(getNecessaryData, dateFormat);

    let convertedData = await convertDataToCsv(conversionData);
    let getDateTimeForFileName = await setFileDateTime();
    let fileName = await setFileNameOfCsv(getDateTimeForFileName);

    await uploadCsvToS3(fileName, convertedData);

    let getPresignedUrl = await rds.preSignedURL(process.env.BucketName, fileName);
    await sendPresignedUrl(getPresignedUrl, connectionId);
}


async function dataManipulation(result, timezone) {
    let Contacts = [];
    for (const item of result) {
        const startTime = await rds.formatTimezone(timezone, item.LoginTime);
        const endTime = await rds.formatTimezone(timezone, item.LogoutTime);
        Contacts.push({
            Username: item.Username,
            Login: startTime,
            Logout: endTime,
            Duration: item.Duration,
        });
    }
    return Contacts;
}


async function getDataFromDB(event) {
    try {
        let aesDecrypt = CryptoJS.AES.decrypt(event.UserId, 'awslambda-aes-encryption-key');
        let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);


        let conDB = await rds.createConnectionwithDB('omningage', false);
        let SQL = `SELECT Username, 
                    ''  AS FirstName ,
                    '' AS LastName,
                    login_time AS LoginTime, 
                    StartDateTime AS LogoutTime,
                    TIMESTAMPDIFF(SECOND,login_time,StartDateTime) AS Duration 
              FROM ${CustomerId}_Login_Logout_Event 
              WHERE Logout = 1 
              AND login_time >= ? AND StartDateTime <= ? 
              AND FIND_IN_SET(Username,COALESCE(?,Username))
              LIMIT ? OFFSET ?`;

        console.log({ SQL });
        let result = await rds.getRecordFromRDS(conDB, SQL, [event.startTime, event.endTime, event.username, parseInt(event.fetchingOffSetAndLimit.pLimit), parseInt(event.fetchingOffSetAndLimit.pOffset)]);
        console.log("result", JSON.stringify(result));
        
        return result;
    }
    catch(e){
        console.log({e});
    }


}