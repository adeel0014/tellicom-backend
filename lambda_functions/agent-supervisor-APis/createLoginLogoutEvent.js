const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { SNSClient, PublishCommand } = require("@aws-sdk/client-sns");

exports.handler = async (event, context, callback) => {
    console.log("Event Body", event.body);
    let customerId = event.headers.userid;
    event = JSON.parse(event.body);
    let userRole = event.userRole;
    let eventType = event.eventType;
    let userName = event.userName;
    let startDateTime = event.startDateTime;
    let result;
    let response = rds.response;
    let decryptedCustomerId;
    decryptedCustomerId = CryptoJS.AES.decrypt(customerId, 'awslambda-aes-encryption-key');
    decryptedCustomerId = decryptedCustomerId.toString(CryptoJS.enc.Utf8);
    let connectCustomerId = customerId != null ? decryptedCustomerId : process.env.customerID;

    try {
        await loginLogoutEventHandling(response, userName, connectCustomerId, eventType, userRole, startDateTime);
    }
    catch (error) {
        console.log("Error in create login logout events", { error });
        JSON.stringify(result);
        let response;
        ({ response } = await sqsImplementation(userRole, eventType, connectCustomerId, userName, startDateTime));

        await snsImplementation();
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        callback(null, response);
    }
};
async function loginLogoutEventHandling(response, userName, connectCustomerId, eventType, userRole, startDateTime) {
    let agentId = await getAgentIdFromCustomerDb(connectCustomerId, userName);

    response.statusCode = 200;
    const conDB = await rds.createConnectionwithDB('omningage', false);

    const tableName = connectCustomerId + '_Login_Logout_Event';
    if (eventType == 'login') {

        const checkLoginBitQuery = `Select * From ${tableName}  Where UserId = ? AND Logout != 1 
                                    AND EventType = 'heartbeat'`;
        const resultOfLoginBit = await rds.getRecordFromRDS(conDB, checkLoginBitQuery, [agentId]);
        const loginEvent = {userRole, userName, eventType, connectCustomerId, startDateTime, agentId, response};
        if (resultOfLoginBit.EventType == 'login' && resultOfLoginBit.Logout == 0) {
            const queryToUpdateLogoutBit = `Update ${tableName} Set Logout = 1 where UserId = ? 
                                            And EventType = 'heartbeat';`;
            await rds.getRecordFromRDS(conDB, queryToUpdateLogoutBit, [agentId]);
            await processLoginEvent(conDB, tableName, loginEvent);
        }
        else {
            await processLoginEvent(conDB, tableName, loginEvent );
        }

    }
    else if (eventType == 'heartbeat') {
        const heartBeatEvent =  {userName, connectCustomerId, startDateTime, response, userRole, agentId};
        await processHeartBeatEvent(conDB, tableName, heartBeatEvent);
    }
    else {
        let idQuery = `SELECT Id FROM ${tableName} WHERE EventType = 'heartbeat' AND UserName = ? AND CustomerId = ?
            ORDER BY Id DESC LIMIT 1;`;
        let resultId = await rds.getRecordFromRDS(conDB, idQuery, [userName, connectCustomerId]);
        let id = resultId[0].Id;
        let logoutQuery = `UPDATE ${tableName} SET StartDateTime = ?, Logout = 1 
            WHERE Id = ?;`;
        let result2 = await rds.getRecordFromRDS(conDB, logoutQuery, [startDateTime, id]);
        if (result2.affectedRows > 0) {
            response.body = JSON.stringify({ message: "Updated Logout" });
        }
    }
    await rds.endConnection(conDB);
}

async function processHeartBeatEvent(conDB, tableName, heartBeatEvent) {
    const {userName, connectCustomerId, startDateTime, response, userRole, agentId} = heartBeatEvent;
    let idQuery = `SELECT * FROM ${tableName} WHERE EventType = 'heartbeat' AND UserName = ? AND CustomerId = ?
            ORDER BY Id DESC LIMIT 1;`;
    let resultId = await rds.getRecordFromRDS(conDB, idQuery, [userName, connectCustomerId]);
    if (resultId[0].Logout == 0) {
        let id = resultId[0].Id;
        let heartbeatQuery = `UPDATE ${tableName} SET StartDateTime = ?
                WHERE Id = ?;`;
        let resultQuery = await rds.getRecordFromRDS(conDB, heartbeatQuery, [startDateTime, id]);
        if (resultQuery.affectedRows > 0) {
            response.body = JSON.stringify({ message: "Updated Heartbeat" });
        }
    }
    else {
        const loginEvent = {userRole, userName, eventType : 'login', connectCustomerId, startDateTime, agentId, response};
        await processLoginEvent(conDB, tableName, loginEvent);

    }
}


async function processLoginEvent(conDB, tableName, loginEvent) {
    const {userRole, userName, eventType, connectCustomerId, startDateTime, agentId, response} = loginEvent;
    const sqlQuery = `INSERT INTO ${tableName} (UserRole,UserName,EventType,CustomerId,StartDateTime, UserId)
        VALUES(?,?,?,?,?,?)`;
    const insertHeartbeatQuery = `INSERT INTO ${tableName} (UserRole,UserName,EventType,CustomerId,StartDateTime, UserId,login_time)
        VALUES(?,?,?,?,?,?,?)`;

    let resp = await rds.getRecordFromRDS(conDB, sqlQuery, [userRole, userName, eventType, connectCustomerId, startDateTime, agentId]);
    if (resp.affectedRows > 0) {
        console.log("Login event inserted into DB");
    }
    let result2 = await rds.getRecordFromRDS(conDB, insertHeartbeatQuery, [userRole, userName, 'heartbeat', connectCustomerId, startDateTime, agentId, startDateTime]);
    if (result2.affectedRows > 0) {
        response.body = JSON.stringify({ message: "Inserted" });
    }

}

async function getAgentIdFromCustomerDb(connectCustomerId, userName) {
    try {

        const selectId = `SELECT UserId from Users where UserName = ?`;
        const con = await rds.createConnectionwithDB(connectCustomerId, false);
        let resp = await rds.getRecordFromRDS(con, selectId, [userName]);
        await rds.endConnection(con);
        let agentId = resp.length > 0 ? resp[0].UserId : null;
        return agentId;
    }
    catch (error) {
        console.log("Error in get agent id", {error, connectCustomerId, userName});
    }
}

async function snsImplementation() {
    let snsParams = {
        Message: 'CreateLoginLogout lambda failed',
        TopicArn: process.env.snsARN,
    };
    const clientSns = new SNSClient();
    const commandSns = new PublishCommand(snsParams);
    await clientSns.send(commandSns);
}

async function sqsImplementation(userRole, eventType, connectCustomerId, userName, startDateTime) {
    const dbObj = {
        userRole: userRole,
        eventType: eventType,
        connectCustomerId: connectCustomerId,
        userName: userName,
        startDateTime: startDateTime,
    };
    let params = {
        MessageBody: JSON.stringify(dbObj),
        QueueUrl: process.env.sqsURL,
        MessageGroupId: '' + Date.now() + '',
        MessageDeduplicationId: '' + Date.now() + '',
    };
    const client = new SQSClient();
    const command = new SendMessageCommand(params);
    const response = await client.send(command);
    return {response};
}
