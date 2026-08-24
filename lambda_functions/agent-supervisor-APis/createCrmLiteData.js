const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");


exports.handler = async (event, context, callback) => {
    console.log("Event Body", event.body);
    const UserId = event.headers.userid || event.headers.Userid;

    let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);

    let data = event.body;
    let temp = JSON.parse(data);

    let contactId = temp.contactId;

    let payloadSet = temp.payload;

    let response = rds.response;
    let callingFunction;

    let conDB = await rds.createConnectionwithDB(UserId, true);
    let timezone = await rds.getTimezone(conDB)
    let timeNow = await rds.formatTimezone(timezone, new Date());
    try {
        callingFunction = await InsertDataInDB(conDB, contactId, CustomerId,response, payloadSet, timeNow);
        if (CustomerId == 'D34IlDeMo' || CustomerId == 'D78EtHaCif') {
            await checkCustomerDetail(conDB, payloadSet);
        }



    }
    catch (error) {
        console.log("Error in create crm lite data", error);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        response.statusCode = callingFunction.statusCode;
        response.body = callingFunction.body;
        callback(null, response);
    }


};
async function InsertDataInDB(conDB, contactId, CustomerId, response, payloadSet, timeNow) {
    let checkDataExist = `SELECT * FROM CrmLite_V2 WHERE ContactId= ?`;
    let resultDataExist = await rds.getRecordFromRDS(conDB, checkDataExist, [contactId]);
    // resultDataExistStringify = 

    if (resultDataExist.length > 0) {
        for (const item of payloadSet) {
            let queryToInsertData = `UPDATE CrmLite_V2 SET Value = ?,CreateDate = ? WHERE Name= ? AND ContactId= ?`;
            let field = [item.value, timeNow, item.name, contactId];
            await rds.getRecordFromRDS(conDB, queryToInsertData, field);

        }
        response.statusCode = 200;
        response.body = JSON.stringify({ message: "updated" });
    }
    else {
        for (const item of payloadSet) {
            let queryToInsertData = `INSERT INTO CrmLite_V2 (Name,Value,ContactId,CustomerId,CreateDate) VALUES(?,?,?,?,?)`;
            let field = [item.name, item.value, contactId, CustomerId, timeNow];
            await rds.getRecordFromRDS(conDB, queryToInsertData, field);
        }
        response.statusCode = 200;
        response.body = JSON.stringify({ message: "inserted" });
    }
    return response;

}




async function checkCustomerDetail(conDB, payloadSet) {
    let customerNumber;
    let customerName;
    let customerEmail;
    for (const item of payloadSet) {
        if (item.name == "CallerTelephone") {
            customerNumber = item.value;
        }
        if (item.name == "CallerEmail") {
            customerEmail = item.value;
        }
        if (item.name == "CallerName") {
            customerName = item.value;
        }
    }

    let checkData = `Select FirstName from Customer_Detail where PrimaryPhone = ?`;
    let checkDataResult = await rds.getRecordFromRDS(conDB, checkData, [customerNumber]);
    if (checkDataResult.length > 0) {
        let updateData = `Update Customer_Detail SET FirstName = '${customerName}', PrimaryPhone = '${customerNumber}', Email = '${customerEmail}' where PrimaryPhone = ?`;
        await rds.getRecordFromRDS(conDB, updateData, [customerNumber]);

    }
    else {
        let insertData = `Insert INTO Customer_Detail (FirstName, PrimaryPhone, Email) VALUES (?,?,?)`;
        await rds.getRecordFromRDS(conDB, insertData, [customerName, customerNumber, customerEmail]);
    }

}
