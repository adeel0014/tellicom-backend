const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {

    console.log("Events:", event);
    const UserId = event.headers.userid || event.headers.Userid;
    let source = event.headers.source;
    console.log("source: ", source);

    let aesDecrypt;
    aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    aesDecrypt = aesDecrypt.toString(CryptoJS.enc.Utf8);

    let conDB = await rds.createConnectionwithDB(aesDecrypt, false, source);
    let timezone = await rds.getTimezone(conDB)
    let startDate = '';
    let endDate = '';
    if (event["startDate"] && event["endDate"]) {
        startDate = await rds.formatTimezone(timezone, new Date(event["startDate"]));
        endDate = await rds.formatTimezone(timezone, new Date(event["endDate"]));

    }
    else {
        startDate = null;
        endDate = null;
    }

    let obj;

    let sql = `SELECT * from Recording_Deletion_Logs where DeletionTime BETWEEN ? AND ?`;
    let field = [
        startDate,
        endDate
    ]
    try {
        const result = await rds.getRecordFromRDS(conDB, sql, field);
        console.log("this result", result)
        await rds.endConnection(conDB);

        if (result.length > 0) {
            obj = {
                status: "200",
                body: []
            }

            for (const item of result) {
                console.log(item);
                obj.body.push({

                    Channel: item.Channel,
                    Duration: item.Duration,
                    ContactDateTime: item.ContactDateTime,
                    Agent: item.Agent,
                    Contact: item.Contact,
                    RecordingDeletedBy: item.RecordingDeletedBy,
                    DeletionReason: item.DeletionReason,
                    DeletionTime: item.DeletionTime,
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
