const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { SNSClient, PublishCommand } = require("@aws-sdk/client-sns");
const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");
const sqsClient = new SQSClient();
const snsClient = new SNSClient();

exports.handler = async (event, context, callback) => {
    console.log("Event:", event);
    let customerId = event.headers.userid;
    console.log("user id", customerId)
    event = JSON.parse(event.body);
    let userRole = event.userRole;
    let eventType = event.eventType;
    let userName = event.userName;
    let startDateTime = event.startDateTime;
    let result;
    let response = rds.response;
    let decryptedCustomerId;
    let dbObj = {};
    // for SQS implementation
    let call;
    let objSNS;
    decryptedCustomerId = CryptoJS.AES.decrypt(customerId, 'awslambda-aes-encryption-key');
    decryptedCustomerId = decryptedCustomerId.toString(CryptoJS.enc.Utf8);
    let connectCustomerId = customerId != null ? decryptedCustomerId : process.env.customerID;
    console.log({ connectCustomerId });
    let conDB = await rds.createConnectionwithDB('omningage', false);
    let con = await rds.createConnectionwithDB(connectCustomerId, false);
    try {
        response.statusCode = 200;
        let selectId = `SELECT UserId from Users where UserName = ?`
        let agentId = await rds.getRecordFromRDS(con, selectId, [userName])
        console.log('agentId: ', agentId)
        agentId = agentId.length > 0 ? agentId[0].UserId : null;
        await rds.endConnection(con)
        let tableName = connectCustomerId + '_Login_Logout_Event'
        if (eventType == 'login') {

            const checkLoginBitQuery = `Select * From ${tableName}  Where UserId = ? AND Logout != 1 
                                    AND EventType = 'heartbeat'`;
            const resultOfLoginBit = await rds.getRecordFromRDS(conDB, checkLoginBitQuery, [agentId]);
            console.log({ resultOfLoginBit });
            const loginEvent = {
                userRole, 
                userName, 
                eventType, 
                connectCustomerId, 
                startDateTime, 
                agentId, 
                response
            };
            if (resultOfLoginBit.EventType == 'login' && resultOfLoginBit.Logout == 0) {
                const queryToUpdateLogoutBit = `Update ${tableName} Set Logout = 1 where UserId = ? 
                                            And EventType = 'heartbeat'`;
                const updateLogoutBit = await rds.getRecordFromRDS(conDB, queryToUpdateLogoutBit, [agentId]);
                console.log({ updateLogoutBit });
                await processLoginEvent(tableName, conDB, loginEvent);
            }
            else {
                result = await processLoginEvent(tableName, conDB, loginEvent);
            }
        }
        else if (eventType == 'heartbeat') {
            const heartBeatEvent = {
                userName, 
                connectCustomerId, 
                startDateTime, 
                response, 
                userRole, 
                agentId
            };
            result = await processHeartBeatEvent(tableName, conDB, heartBeatEvent);
        }
        else {
            let idQuery = `SELECT Id FROM ${tableName} WHERE EventType = 'heartbeat' AND UserName = ? AND CustomerId = ?
            ORDER BY Id DESC LIMIT 1;`;
            let resultId = await rds.getRecordFromRDS(conDB, idQuery, [userName, connectCustomerId]);
            console.log(resultId);
            let id = resultId[0].Id;
            let logoutQuery = `UPDATE ${tableName} SET StartDateTime = ?, Logout = 1 
            WHERE Id = ?;`
            let result2 = await rds.getRecordFromRDS(conDB, logoutQuery, [startDateTime, id]);
            console.log(result2);
            if (result2.affectedRows > 0) {
                response.body = JSON.stringify({ message: "Updated Logout" })
            }
        }
    }
    catch (error) {
        console.log({ error });
        JSON.stringify(result);
        dbObj = {
            userRole: userRole,
            eventType: eventType,
            connectCustomerId: connectCustomerId,
            userName: userName,
            startDateTime: startDateTime,
        }
        const params = {
            MessageBody: JSON.stringify(dbObj),
            QueueUrl: process.env.sqsURL,
            MessageGroupId: '' + Date.now() + '',
            MessageDeduplicationId: '' + Date.now() + '',
        };
        console.log({ params });
        const sqsCommand = new SendMessageCommand(params);
        call = await sqsClient.send(sqsCommand);
        console.log("data in try: ", call);
        const snsParams = {
            Message: 'warning restricted area',
            TopicArn: process.env.snsARN,
        };
        console.log({ snsParams });
        const snsCommand = new PublishCommand(snsParams);
        objSNS = await snsClient.send(snsCommand);
        console.log("SNS : ", objSNS);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }
};
async function processHeartBeatEvent(tableName, conDB, heartBeatEvent ) {
    const {
        userName, 
        connectCustomerId, 
        startDateTime, 
        response, 
        userRole, 
        agentId
    } = heartBeatEvent;
    let result
    const idQuery = `SELECT * FROM ${tableName} WHERE EventType = 'heartbeat' AND UserName = ? AND CustomerId = ?
            ORDER BY Id DESC LIMIT 1;`;
    const resultId = await rds.getRecordFromRDS(conDB, idQuery, [userName, connectCustomerId]);
    console.log("resultId", resultId);
    if (resultId[0].Logout == 0) {
        console.log('Here...');
        const id = resultId[0].Id;
        const heartbeatQuery = `UPDATE ${tableName} SET StartDateTime = ?
                WHERE Id = ?;`;
        const resultQuery = await rds.getRecordFromRDS(conDB, heartbeatQuery, [startDateTime, id]);
        console.log(resultQuery);
        if (resultQuery.affectedRows > 0) {
            response.body = JSON.stringify({ message: "Updated Heartbeat" });
        }
    }
    else {
        let sqlQuery = `INSERT INTO ${tableName} (UserRole,UserName,EventType,CustomerId,StartDateTime, UserId)
        VALUES(?,?,?,?,?,?)`;
        result = await rds.getRecordFromRDS(conDB, sqlQuery, [userRole, userName, 'login', connectCustomerId, startDateTime, agentId]);
        console.log(result);
        if (result.affectedRows > 0) {
            console.log("data inserted of login event");
        }
        const insertHeartbeat = `INSERT INTO ${tableName} (UserRole,UserName,EventType,CustomerId,StartDateTime, UserId,login_time)
        VALUES(?,?,?,?,?,?,?)`;
        const result2 = await rds.getRecordFromRDS(conDB, insertHeartbeat, [userRole, userName, 'heartbeat', connectCustomerId, startDateTime, agentId, startDateTime]);
        console.log(result2);
        if (result2.affectedRows > 0) {
            console.log("rows affected : ", result2.affectedRows);
            response.body = JSON.stringify({ message: "Inserted" });
        }
    }
    return result;
}

async function processLoginEvent(tableName, conDB, loginEvent) {
    const {
        userRole, 
        userName, 
        eventType, 
        connectCustomerId, 
        startDateTime, 
        agentId, 
        response
    } = loginEvent;
    let sqlQuery = `INSERT INTO ${tableName} (UserRole,UserName,EventType,CustomerId,StartDateTime, UserId)
        VALUES(?,?,?,?,?,?)`;
    const result = await rds.getRecordFromRDS(conDB, sqlQuery, [userRole, userName, eventType, connectCustomerId, startDateTime, agentId]);
    console.log(result);
    if (result.affectedRows > 0) {
        console.log("data inserted of login event");
    }
    let insertHeartbeat = `INSERT INTO ${tableName} (UserRole,UserName,EventType,CustomerId,StartDateTime, UserId,login_time)
        VALUES(?,?,?,?,?,?,?)`;
    let result2 = await rds.getRecordFromRDS(conDB, insertHeartbeat, [userRole, userName, 'heartbeat', connectCustomerId, startDateTime, agentId, startDateTime]);
    console.log(result2);
    if (result2.affectedRows > 0) {
        response.body = JSON.stringify({ message: "Inserted" });
    }
    return result;
}
