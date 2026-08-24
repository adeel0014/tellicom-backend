const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {

    console.log("Events:", event);
    const UserId = event.headers.userid || event.headers.Userid;
    let source = event.headers.source;
    console.log("source: ",source);
    let aesDecrypt;
    aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    aesDecrypt = aesDecrypt.toString(CryptoJS.enc.Utf8);
    let startDate = event["startDate"] ? event["startDate"]: null;
    let endDate = event["endDate"] ? event["endDate"]: null;
    let queues = event["queues"];
    console.log({queues});
    queues = queues == [] || queues == ''?null:queues.toString();
    let conDB = await rds.createConnectionwithDB(aesDecrypt, false,source);
    let obj;

    let sql = `SELECT ContactAddress,
    date(InitiationTimestamp) as Date,
    cast(InitiationTimestamp as time) as Starttime,
	cast(DisconnectTimestamp as time) as Endtime,
	cast(EnqueueTime as time) as EnqueueTime,
    QueueName,
    QueueDuration
    FROM
    Reporting_Call_Detail
    WHERE
    FIND_IN_SET(QueueName, IFNULL(?,QueueName))
    AND Channel = 'VOICE'
    AND InitiationMethod  in ('INBOUND','TRANSFER' ,'QUEUE_TRANSFER','WEBRTC_API')
    AND DisconnectReason = 'CUSTOMER_DISCONNECT'
    AND ConnectedToAgentTimestamp IS NULL
    AND date(InitiationTimestamp) BETWEEN ? AND ? order by date(InitiationTimestamp) asc`;
    let field = [
        queues,
        startDate,
        endDate
    ]
    try {
        const result = await rds.getRecordFromRDS(conDB, sql, field);
        await rds.endConnection(conDB);

        if (result.length > 0) {
            obj = {
                status: "200",
                body: []
            }

            for (const item of result) {
                console.log(item);
                obj.body.push({
                    contact: item.ContactAddress,
                    date: item.Date,
                    Starttime: item.Starttime,
                    Endtime: item.Endtime,
                    QueueName: item.QueueName,
                    QueueDuration: item.QueueDuration,
                    EnqueueTime: item.EnqueueTime
                })

            }
        }
    }
    catch (err) {
        context.fail(
            JSON.stringify({
                status: 501,
                message: err,
            })
        );
    }
    finally {
        callback(null, obj)
    }
};
