const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);

    let response = rds.response;
    let conDB;

    try {
        const UserId = event.headers.userid || event.headers.Userid;
        if (!UserId) throw new Error("UserId not found in headers");

        const aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
        const CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);

        if (!event.body) throw new Error("Request body is empty");

        const temp = JSON.parse(event.body);
        if (!temp || !Array.isArray(temp) || temp.length === 0) throw new Error("Request body must be a non-empty array");

        conDB = await rds.createConnectionwithDB(UserId, true);
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());

        const [countResult] = await rds.getRecordFromRDS(conDB, `SELECT COUNT(*) as total FROM CRM_Schema WHERE CustomerId = ?`, [CustomerId]);
        if (countResult.total + temp.length > 30) {
            response.statusCode = 400;
            response.body = JSON.stringify({ status: 400, message: `Maximum 30 CRM fields allowed. Current: ${countResult.total}` });
            return callback(null, response);
        }

        for (const item of temp) {
            const result = await processField(conDB, item, CustomerId, timeNow, UserId);
            response.statusCode = result.statusCode;
            response.body = result.body;
        }
    } catch (error) {
        console.log("ERROR:", error.message);
        response.statusCode = 500;
        response.body = JSON.stringify({ error: error.message || 'Unknown error occurred' });
        callback(null, response);
    } finally {
        if (conDB) await rds.endConnection(conDB);
        callback(null, response);
    }
};

function validateDropdownOptions(name, dropdownOptions) {
    if (!Array.isArray(dropdownOptions) || dropdownOptions.length < 1 || dropdownOptions.length > 10) {
        return `dropdownOptions for "${name}" must be an array of 1–10 items`;
    }
    if (dropdownOptions.some(opt => opt.length > 15)) {
        return `Each dropdown option for "${name}" must be ≤ 15 characters`;
    }
    return null;
}

function buildAuditParams(item, UserId, timeNow) {
    const messageId = `${item.Module}_${item.SubModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    return {
        MessageBody: JSON.stringify({
            UserId, DateCreated: timeNow, Name: item.name, CreatedBy: item.CreatedBy,
            EventType: item.EventType, Module: item.Module, SubModule: item.SubModule, Reason: item.Reason
        }),
        QueueUrl: process.env.queueUrl,
        MessageGroupId: `${item.Module}_${item.SubModule}`,
        MessageDeduplicationId: messageId
    };
}

async function processField(conDB, item, CustomerId, timeNow, UserId) {
    let { name, displayName, dataType, dropdownOptions, description, defaultValue, enableDisableBit, CreatedBy: createdBy } = item;

    if (dropdownOptions) {
        const validationError = validateDropdownOptions(name, dropdownOptions);
        if (validationError) return { statusCode: 400, body: JSON.stringify({ status: 400, message: validationError }) };
        dropdownOptions = JSON.stringify(dropdownOptions);
    }

    const checkIfExists = await rds.getRecordFromRDS(conDB, `Select Name from CRM_Schema where Name = ?`, [name]);
    if (checkIfExists.length > 0) {
        return { statusCode: 409, body: JSON.stringify({ message: "Already exists" }) };
    }

    const queryForCrmData = `INSERT INTO CRM_Schema (Name,DisplayName,DataType,DropdownOptions,Description,DefaultValue,EnableDisable,CreatedBy,CreateDate,CustomerId) VALUES(?,?,?,?,?,?,?,?,?,?)`;
    const field = [name, displayName, dataType, dropdownOptions, description, defaultValue, enableDisableBit, createdBy, timeNow, CustomerId];
    const resultForCrmData = await rds.getRecordFromRDS(conDB, queryForCrmData, field);
    console.log("resultForCrmData", resultForCrmData);

    await sqs.send(new SendMessageCommand(buildAuditParams(item, UserId, timeNow)));

    return { statusCode: 200, body: JSON.stringify({ status: 200, message: "Data has been added successfully" }) };
}