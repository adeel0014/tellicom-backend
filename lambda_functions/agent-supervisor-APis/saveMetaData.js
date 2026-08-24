const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    let response = rds.response;
    const userid = event.headers.userid || event.headers.Userid;

    try {

        // payload Validation
        const schema = Joi.object().keys({
            contactId: Joi.string().required(),
            callType: Joi.string(),
            tagIds: Joi.array().items(Joi.number()),
            wrapupIds: Joi.array().items(Joi.number()),
            agentName: Joi.string(),
            contactNote: Joi.string().allow(null, ''),
        }).unknown(false);

        let body = event.body;
        if (typeof(event.body) == 'string') {
            body = JSON.parse(event.body)
        }
        const requestData = schema.validate({ ...body });
        if (requestData.error) {
            console.log(requestData.error);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", requestData.error.details);
        }
        else {
            console.log("validated data: ", requestData);
            // inserting data in the db
            const insertedDataResult = await insertionInDatabase(requestData.value, userid);
            if (!insertedDataResult) {
                console.log("Inserted Data Result: ", insertedDataResult)
                throw new Error(response);
            }
        }
        response.statusCode = 200;
        response.body = JSON.stringify({ message: "Data has been added successfully" });
        console.log(response);
        callback(null, response);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = 500;
        response.body = JSON.stringify(error);
        console.log({ response });
        throw new Error(response);
    }
};

async function insertionInDatabase(data, userid) {
    const conDB = await rds.createConnectionwithDB(userid, true);
    try {
        conDB.beginTransaction();

        await insertContactDetails(conDB, data);

        if (data.wrapupIds.length > 0)
            await insertWrapupCodes(conDB, data);
        if (data.tagIds.length > 0)
            await insertTags(conDB, data);
        if (data.contactNote && data.contactNote != '')
            await insertContactNotes(conDB, data);
        conDB.commit();
        let connectionCheck = await checkConnection(conDB);
        if (connectionCheck) {
            console.log("successfully ended connection");
            await rds.endConnection(conDB);
        }
        return true;
    }
    catch (err) {
        conDB.rollback();
        let connectionCheck = await checkConnection(conDB);
        if (connectionCheck) {
            console.log("ending connnection in catch due to err: ", err);
            await rds.endConnection(conDB);
        }
        return false;
    }
}
async function checkConnection(conDb) {
    try {
        let checkQuery = `Select 1`;
        await rds.getRecordFromRDS(conDb, checkQuery, []);
        return true;
    }
    catch (e) {
        console.log("error in check connection function", e);
        return false;
    }

}

async function insertWrapupCodes(conDB, data) {
    const wrapupIds = data.wrapupIds.map((wrapupId) => [
        data.contactId,
        wrapupId,
    ]);
    const queryToInsertWrapup = `Insert into Contact_Wrapup (ContactId,WrapupId) Values ?`;
    await rds.getRecordFromRDS(conDB, queryToInsertWrapup, [wrapupIds]);
}

async function insertTags(conDB, data) {
    const contactTagIds = data.tagIds.map((TagId) => [
        data.contactId,
        TagId,
    ]);
    const queryToInsertTag = `Insert into Contact_Tag (ContactId,TagId) Values ?`;
    await rds.getRecordFromRDS(conDB, queryToInsertTag, [contactTagIds]);
}

async function insertContactNotes(conDB, data) {
    let timezone = await rds.getTimezone(conDB);
    let timeNow = await rds.formatTimezone(timezone, new Date());
    const queryToInsertNotes = `Insert into Contact_Notes (ContactId,Description,CreatedBy,CreatedDate) Values (?,?,?,?)`;
    const fieldforqueryToInsertNotes = [data.contactId, data.contactNote, data.agentName, timeNow];
    await rds.getRecordFromRDS(conDB, queryToInsertNotes, fieldforqueryToInsertNotes);
}

async function insertContactDetails(conDB, data) {
    let fields = [];

    let queryToInsertData;
    if (data.callType && data.callType !== 'simple') {
        queryToInsertData = `INSERT INTO Call_Detail (ContactId, CallType) 
    Values (? , ?)
    ON DUPLICATE KEY UPDATE 
    CallType=?`;
        fields.push(data.contactId);
        fields.push(data.callType);
        fields.push(data.callType);
    }
    else {
        queryToInsertData = "INSERT IGNORE INTO Call_Detail (ContactId) Values (?)";
        fields.push(data.contactId);
    }
    console.log("query: ", queryToInsertData);
    console.log("fields: ", fields);

    await rds.getRecordFromRDS(conDB, queryToInsertData, fields);
}
