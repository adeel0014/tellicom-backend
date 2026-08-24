const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);

    let body = JSON.parse(event.body);

    let ContactId = body["ContactId"];
    let CallingNumber = body["CallingNumber"];

    CallingNumber = CallingNumber != null ? CallingNumber : null;
    let CalledNumber = body["CalledNumber"];
    CalledNumber = CalledNumber != null ? CalledNumber : null;
    let NodeName = body["NodeName"];
    NodeName = NodeName != null ? NodeName : null;
    let Type = body["Type"];
    let DateTime1 = new Date().setMilliseconds(0);
    DateTime1 = new Date(DateTime1).toISOString();
    console.log({ DateTime1 });
    let dateTime = body["DateTime"] ? body["DateTime"] : DateTime1;

    let isEncrypted = true;
    let UserId = event.headers.userid || event.headers.Userid;
    if (!UserId) {
        UserId = await getUserId(body["InstanceARN"]);
        isEncrypted = false;
    }
    console.log("contactid   ", ContactId);
    let sql1;
    let fields;
    let response = rds.response;

    try {

        if (Type != "SYSTEM") {

            let conDB = await rds.createConnectionwithDB(UserId, isEncrypted);

            let timezone = await rds.getTimezone(conDB);
            dateTime = await rds.formatTimezone(timezone, dateTime);

            sql1 = `INSERT into  IVR_Journey(ContactId, CallingNumber, CalledNumber, NodeName, DateTime,Type)  Values(?,?,?,?,?,?)`;
            fields = [ContactId, CallingNumber, CalledNumber, NodeName, dateTime, Type];
            await rds.getRecordFromRDS(conDB, sql1, fields);
            await rds.endConnection(conDB);

        }

        response.statusCode = 200;
        response.body = JSON.stringify({ 'message': 'procssed successfully' });
        callback(null, response);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }

};
async function getUserId(InstanceARN) {
    let result;
    if (InstanceARN) {
        InstanceARN = InstanceARN.split("/")[1]
        let con = await rds.createConnectionwithDB('omningage', false);
        let sql = `SELECT AWSCustomerID from OmniCustomerDetails where AWSConnectNo = ?`
        result = await rds.getRecordFromRDS(con, sql, [InstanceARN]);
        await rds.endConnection(con);
        return result[0].AWSCustomerID;
    }

}