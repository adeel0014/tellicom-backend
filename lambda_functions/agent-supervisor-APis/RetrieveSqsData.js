const { SQSClient, ReceiveMessageCommand } = require("@aws-sdk/client-sqs");
const rds = require('rds')
const sqsClient = new SQSClient();

exports.handler = async function(event, context, callback) {
    console.log(" DATA IN EVENT", event);
    let receive;
    const params = {
        QueueUrl: 'https://sqs.eu-central-1.amazonaws.com/132387760551/LoginLogout.fifo',
        MaxNumberOfMessages: '10',
    };
    const command = new ReceiveMessageCommand(params);
    receive = await sqsClient.send(command);
    console.log("data in try: ", JSON.parse(receive.Messages[0].Body));

    let conDB = await rds.createConnectionwithDB('omningage', false)

    for (const message of receive.Messages) {
        let data = JSON.parse(message.Body)
        let sql = `INSERT INTO Login_Logout_Event(UserId,UserRole,UserName,EventType,CustomerId,StartDateTime)
        VALUES('${data.userId}','${data.userRole}','${data.userName}',
        '${data.eventType}', '${data.connectCustomerId}', '${data.startDateTime}')`
        console.log({ sql });
        await rds.getRecordFromRDS(conDB, sql)
    }


};
