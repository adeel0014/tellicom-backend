const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");

exports.handler = async (event, context, callback) => {
    console.log("event", event);
    const { UserId, ContactId } = parseInput(event);
    const CustomerId = decryptUserId(UserId);
    const response = rds.response;
    let conDB;

    try {
        conDB = await rds.createConnectionwithDB(UserId, true);
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());

        let crmData = await fetchCRMData(conDB, ContactId);
        console.log("result", crmData);

        if (crmData.length > 0) {
            crmData = transformCRMData(crmData);
            sendSuccessResponse(response, crmData);
        } else {
            console.log("in else");
            const fields = await fetchCRMSchema(conDB);
            console.log({ resultFields: fields });
            const initializedFields = initializeFieldValues(fields);
            await insertCRMData(conDB, initializedFields, ContactId, CustomerId, timeNow);
            sendSuccessResponse(response, initializedFields);
        }
    } catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode || 500;
        response.body = JSON.stringify(error);
    } finally {
        if (conDB) await rds.endConnection(conDB);
        callback(null, response);
    }
};

function parseInput(event) {
    return {
        UserId: event.headers.userid || event.headers.Userid,
        ContactId: event.queryStringParameters.ContactId
    };
}

function decryptUserId(userId) {
    const aesDecrypt = CryptoJS.AES.decrypt(userId, 'awslambda-aes-encryption-key');
    return aesDecrypt.toString(CryptoJS.enc.Utf8);
}

async function fetchCRMData(conDB, contactId) {
    const query = `Select t1.*, t2.DataType, t2.DisplayName, t2.DropdownOptions from CrmLite_V2 t1 inner join CRM_Schema t2 on t1.Name = t2.Name where contactId =? 
        AND t2.EnableDisable = 1`;
    return await rds.getRecordFromRDS(conDB, query, [contactId]);
}

async function fetchCRMSchema(conDB) {
    const query = `SELECT * FROM CRM_Schema WHERE EnableDisable = 1`;
    return await rds.getRecordFromRDS(conDB, query);
}

function transformCRMData(data) {
    return data.map(item => {
        if (item.DataType === 'Boolean') {
            item.Value = parseInt(item.Value);
        }
        item.DisplayName = item.DisplayName || item.Name;
        item.DropdownOptions = item.DropdownOptions ? JSON.parse(item.DropdownOptions) : null;
        return item;
    });
}

function initializeFieldValues(fields) {
    return fields.map(field => {
        field.Value = getDefaultValue(field.DataType);
        field.DisplayName = field.DisplayName || field.Name;
        field.DropdownOptions = field.DropdownOptions ? JSON.parse(field.DropdownOptions) : null;
        return field;
    });
}

function getDefaultValue(dataType) {
    const defaults = {
        'Boolean': false,
        'String': '',
        'Integer': 0,
        'UniqueIdentifier': ''
    };
    return defaults[dataType] !== undefined ? defaults[dataType] : '';
}

async function insertCRMData(conDB, fields, contactId, customerId, timeNow) {
    const query = `INSERT INTO CrmLite_V2 (Name,Value,ContactId,CustomerId,CreateDate) VALUES(?,?,?,?,?)`;
    
    for (const field of fields) {
        const params = [field.Name, field.Value, contactId, customerId, timeNow];
        console.log({ queryToInsertData: query });
        console.log("field2: ", params);
        const queryResult = await rds.getRecordFromRDS(conDB, query, params);
        console.log({ queryResult });
    }
}

function sendSuccessResponse(response, data) {
    response.statusCode = 200;
    response.body = JSON.stringify(data);
    console.log('response', response);
}
