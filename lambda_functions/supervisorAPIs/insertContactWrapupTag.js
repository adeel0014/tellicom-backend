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
            tagIds: Joi.array().items(Joi.number()),
            wrapupIds: Joi.array().items(Joi.number()),
            updatedBy: Joi.string(),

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
            await insertionInDatabase(requestData.value, userid);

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
    }
};

async function insertionInDatabase(data, userid) {
    const conDB = await rds.createConnectionwithDB(userid, true);
    if (data.wrapupIds.length > 0)
        await insertWrapupCodes(conDB, data);
    if (data.tagIds.length > 0)
        await insertTags(conDB, data);
    await rds.endConnection(conDB);

}

async function insertWrapupCodes(conDB, data) {
    const wrapupIds = data.wrapupIds.map((wrapupId) => [
        data.contactId,
        wrapupId,
        data.updatedBy
    ]);
    const queryToInsertWrapup = `Insert into Contact_Wrapup (ContactId,WrapupId,UpdatedBy,UpdatedDate) VALUES (?, ?, ?, NOW())`;

    // Loop through the wrapupIds array and execute the query for each row
    for (const wrapupId of wrapupIds) {
        await rds.getRecordFromRDS(conDB, queryToInsertWrapup, wrapupId);
    }
}

async function insertTags(conDB, data) {
    const contactTagIds = data.tagIds.map((TagId) => [
        data.contactId,
        TagId,
        data.updatedBy
    ]);
    const queryToInsertTags = `Insert into Contact_Tag (ContactId,TagId,UpdatedBy,UpdatedDate) VALUES (?, ?, ?, NOW())`;

    // Loop through the contactTagIds array and execute the query for each row
    for (const contactTagId of contactTagIds) {
        await rds.getRecordFromRDS(conDB, queryToInsertTags, contactTagId);
    }
}
