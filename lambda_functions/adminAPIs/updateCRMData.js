const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");


exports.handler = async (event, context, callback) => {
    console.log("event", event);
    const UserId = event.headers.userid || event.headers.Userid;
    let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    let ContactId = event.queryStringParameters.ContactId;
    console.log("ContactId: ", ContactId);
    let parsedBody = JSON.parse(event.body);
    let data = parsedBody.data;

    let updateCall = parsedBody.updateCall;
    console.log("updateCall: ", updateCall);
    let response = rds.response;

    let conDB = await rds.createConnectionwithDB(UserId, true);
    let timezone = await rds.getTimezone(conDB)
    let timeNow = await rds.formatTimezone(timezone, new Date());
    console.log('data in put ', data)
    console.log(data.length)

    try {

        await updateDataInDB(data, conDB, ContactId, CustomerId, updateCall, timeNow);

        response.statusCode = 200;
        response.body = JSON.stringify({ message: "success" });
        console.log('response', response);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }


};
async function updateDataInDB(data, conDB, ContactId, CustomerId, updateCall, timeNow) {

    if (updateCall) {
        let deleteData = `DELETE FROM CrmLite_V2 WHERE ContactId = ?`;
        let fetchData = await rds.getRecordFromRDS(conDB, deleteData, [ContactId])
        console.log("fetchData: ", fetchData);
    }
    for (const item of data) {
        let id = item.Id;
        console.log("id:", id);
        let value = item.value;
        console.log("value:", value);
        if (updateCall) {

            let insertData = `INSERT INTO CrmLite_V2 (Name,Value,ContactId,CustomerId,CreateDate) VALUES (?,?,?,?,?)`;
            let field2 = [id, value, ContactId, CustomerId, timeNow];
            let resultOfInsertData = await rds.getRecordFromRDS(conDB, insertData, field2);
            console.log("result Of Insert Data: ", resultOfInsertData);
        }
        else {
            let queryToInsertData = `UPDATE CrmLite_V2 SET Value = ?,CreateDate = ? WHERE Name = ? AND ContactId = ?`;
            let field = [value, new Date(Date.now()), id, ContactId];
            let queryResult = await rds.getRecordFromRDS(conDB, queryToInsertData, field);
            console.log({ queryResult });
        }

    }

}
