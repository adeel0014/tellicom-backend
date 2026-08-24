const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    let conDB;
    let response = rds.response;
    const userid = event.headers.userid || event.headers.Userid;
    try {
        const schema = Joi.object().keys({
            contactId: Joi.string().required()
        }).unknown(false)
        const requestData = schema.validate({ ...event.queryStringParameters });
        if (requestData.error) {
            console.log(requestData.error);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", requestData.error.details);
        }
        console.log({ requestData })
        conDB = await rds.createConnectionwithDB(userid, true);
        const [tags, wrapups, contactNotes, contactSummary] = await Promise.all([
            getTagData(conDB,requestData.value.contactId),
            getWrapupData(conDB, requestData.value.contactId),
            getContactNotesData(conDB, requestData.value.contactId),
            getContactSummaryData(conDB, requestData.value.contactId)

        ]);
        await rds.endConnection(conDB);
        console.log("anfter con end", conDB.stream.connecting)
        let finalResponse = {
           tags,
           wrapups,
           contactNotes,
           contactSummary
        };
        response.statusCode = 200;
        response.body = JSON.stringify(finalResponse);
        console.log("my response: ", finalResponse)
        callback(null, response);


    }
    catch (e) {
        conDB.ping( (pingError) => {
            if (pingError) {
                console.log('Connection to MySQL database failed.');
            }
            else {
                console.log('Connected to MySQL database.');
                rds.endConnection(conDB);
            }
        });
        
        console.log("error: ", e)
        JSON.stringify({
            status: 500,
            body: e,
        });
    }
}
async function getTagData(conDB, contactId) {
    const getTagDataFromQuery = `SELECT t.Name, t.TagId FROM Contact_Tag ct JOIN Tag t ON t.TagId = ct.TagId WHERE ct.ContactId = ?`;
    return await rds.getRecordFromRDS(conDB, getTagDataFromQuery, [contactId]);
}


async function getWrapupData(conDB, contactId) {
    const getWrapUpDataFromQuery = `SELECT t.Name, t.WrapupId FROM Contact_Wrapup cw join Wrapup_Codes t  on t.WrapupId = cw.WrapupId where cw.ContactId = ?`;
    return await rds.getRecordFromRDS(conDB, getWrapUpDataFromQuery, [contactId]);
}

async function getContactNotesData(conDB, contactId) {
    const getContactNotesFromQuery = `SELECT Description FROM Contact_Notes where ContactId = ?`;
    return await rds.getRecordFromRDS(conDB, getContactNotesFromQuery, [contactId]);
}

async function getContactSummaryData(conDB, contactId) {
    const getContactSummaryQuery = `SELECT Summary FROM Post_Contact_Analytics WHERE ContactId = ?`;
    const result = await rds.getRecordFromRDS(conDB, getContactSummaryQuery, [contactId]);

    if (result?.length) {
        return result[0].Summary;
    }
    return null;
}

