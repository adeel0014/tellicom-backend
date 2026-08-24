const rds = require("rds");
const Joi = require("rds/node_modules/joi");

let conDB;
exports.handler = async (event, context, callback) => {
    console.log("Events:", event);
    const response = rds.response;
    const userId = event.headers.userid || event.headers.Userid;

    try {
        // Validate payload
        const schema = Joi.object({
            contactId: Joi.string().required(),
            tagIds: Joi.array().items(Joi.number()),
            wrapupIds: Joi.array().items(Joi.number()),
            updatedBy: Joi.string()
        }).unknown(false);

        const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate(body);

        if (error) {
            console.log('Error in payload: ', error.details);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        console.log("Validated data:", value);
        conDB = await rds.createConnectionwithDB(userId, true);

        // Insert data into the database
        if (value.wrapupIds.length) {
            await handleCodes(value, 'wrapup');
        }
        if (value.tagIds.length) {
            await handleCodes(value, 'tag');
        }
        await rds.endConnection(conDB);

        response.statusCode = 200;
        response.body = JSON.stringify({ message: "Data has been added successfully" });
        callback(null, response);
    } catch (error) {
        console.error("Error :", error);
        response.statusCode = 500;
        response.body = JSON.stringify({ error: "Internal Server Error"});
        callback(null, response);
    }
};


async function handleCodes(data, type) {
    try {
        const tableName = type === 'wrapup' ? 'Contact_Wrapup' : 'Contact_Tag';
        const idField = type === 'wrapup' ? 'WrapupId' : 'TagId';

        const newIds = type === 'wrapup' ? data.wrapupIds : data.tagIds;

        const existingIdsResult = await rds.getRecordFromRDS(conDB, `SELECT ${idField} FROM ${tableName} WHERE ContactId = ?`, [data.contactId]);
        const existingIds = Array.isArray(existingIdsResult) && existingIdsResult.length > 0
            ? existingIdsResult.map(row => row[idField])
            : [];

        const idsToDelete = existingIds.length > 0 ? existingIds.filter(id => !newIds.includes(id)) : [];
        const idsToInsert = newIds.filter(id => !existingIds.includes(id));

        if (idsToDelete?.length) {
            await rds.getRecordFromRDS(conDB, `DELETE FROM ${tableName} WHERE ContactId = ? AND ${idField} IN (?)`, [data.contactId, idsToDelete]);
        }

        if (idsToInsert?.length) {
            console.log(`Inserting ${type} IDs:`, idsToInsert);
            const values = idsToInsert.map(id => [data.contactId, id, data.updatedBy, new Date()]);
            await rds.getRecordFromRDS(conDB, `INSERT INTO ${tableName} (ContactId, ${idField}, UpdatedBy, UpdatedDate) VALUES ?`, [values]);
        }
        console.log(`${type}Ids processed successfully.`);
        return true;
    } catch (error) {
        console.error(`Error handling ${type} IDs:`, error);
        throw error;
    }
}
