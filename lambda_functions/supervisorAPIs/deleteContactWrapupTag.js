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
        await deleteContactWrapupCodes(conDB, data);
    if (data.tagIds.length > 0)
        await deleteContactTags(conDB, data);
    await rds.endConnection(conDB);
}

async function deleteContactWrapupCodes(conDB, data) {
    const queryToDeleteWrapup = `DELETE FROM Contact_Wrapup WHERE ContactId = ? AND FIND_IN_SET (WrapupId, ?) > 0`;
    const wrapupIds = data.wrapupIds.join(',');
    console.log({ queryToDeleteWrapup });
    await rds.getRecordFromRDS(conDB, queryToDeleteWrapup, [data.contactId, wrapupIds]);
}

async function deleteContactTags(conDB, data) {
    const queryToDeleteTag = `Delete from Contact_Tag where ContactId = ? and  FIND_IN_SET (TagId, ?) > 0`;
    const tagIds = data.tagIds.join(',');
    console.log({ queryToDeleteTag });
    await rds.getRecordFromRDS(conDB, queryToDeleteTag, [data.contactId, tagIds]);
}
