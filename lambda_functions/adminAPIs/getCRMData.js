const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

function extractUserData(event) {
    const UserId = event.headers.userid || event.headers.Userid;
    const aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    const CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    const ContactId = event.queryStringParameters.ContactId;
    return { UserId, CustomerId, ContactId };
}

function transformBooleanValues(records) {
    for (const record of records) {
        if (record.DataType == 'Boolean') {
            record.Value = parseInt(record.Value);
        }
        record.DisplayName = record.DisplayName || record.Name;
        record.DropdownOptions = record.DropdownOptions ? JSON.parse(record.DropdownOptions) : null;
    }
}

function setDefaultValues(fields) {
    for (const field of fields) {
        if (field.DataType == 'Boolean') {
            field.Value = false;
        }
        else if (field.DataType == 'String') {
            field.Value = '';
        }
        else if (field.DataType == 'Integer') {
            field.Value = 0;
        }
        else if (field.DataType == 'UniqueIdentifier') {
            field.Value = '';
        }
        field.DisplayName = field.DisplayName || field.Name;
        field.DropdownOptions = field.DropdownOptions ? JSON.parse(field.DropdownOptions) : null;
    }
}

async function fetchExistingCRMData(conDB, ContactId) {
    const selectQuery = `Select t1.*, t2.DataType, t2.DisplayName, t2.DropdownOptions from CrmLite_V2 t1 inner join CRM_Schema t2 on t1.Name = t2.Name where contactId =? 
        AND t2.EnableDisable = 1`;
    const field = [ContactId];
    return await rds.getRecordFromRDS(conDB, selectQuery, field);
}

async function fetchCRMSchema(conDB) {
    const fetchFields = `SELECT * FROM CRM_Schema WHERE EnableDisable = 1`;
    return await rds.getRecordFromRDS(conDB, fetchFields);
}

async function insertCRMRecords(conDB, fields, ContactId, CustomerId, timeNow) {
    for (const field of fields) {
        const queryToInsertData = `INSERT INTO CrmLite_V2 (Name,Value,ContactId,CustomerId,CreateDate) VALUES(?,?,?,?,?)`;
        const fieldValues = [field.Name, field.Value, ContactId, CustomerId, timeNow];
        const queryResult = await rds.getRecordFromRDS(conDB, queryToInsertData, fieldValues);
        console.log({ queryResult });
    }
}

exports.handler = async (event, context, callback) => {
    console.log('queryStringParameter: ', event.queryStringParameters);
    let conDB;
    let response = rds.response;
    try {
    const { UserId, CustomerId, ContactId } = extractUserData(event);
    conDB = await rds.createConnectionwithDB(UserId, true);
    
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());
        
        const result = await fetchExistingCRMData(conDB, ContactId);
        
        if (result.length > 0) {
            transformBooleanValues(result);
            response.statusCode = 200;
            response.body = JSON.stringify(result);
        } else {
            const resultFields = await fetchCRMSchema(conDB);
            console.log({ resultFields });
            
            setDefaultValues(resultFields);
            await insertCRMRecords(conDB, resultFields, ContactId, CustomerId, timeNow);
            response.statusCode = 200;
            response.body = JSON.stringify(resultFields);
        }
        await rds.endConnection(conDB);
        callback(null, response);
    }
    catch (error) {
        console.log("Error in getting CRM data:", {error, userId: event.headers?.userid || null, ContactId: event.queryStringParameters?.ContactId || null});
        if (conDB) { await rds.endConnection(conDB); }
        response.statusCode = error.statusCode || 500;
        response.body = JSON.stringify({ error: error.message });
        callback(null, response);
    }
};
