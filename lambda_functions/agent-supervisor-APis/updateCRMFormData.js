const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

const schema = Joi.object({
    userid: Joi.string().required(),
    records: Joi.array().items(
        Joi.object({
            contact_id: Joi.string().max(255).required(),
            queue_id: Joi.string().max(255).optional(),
            form_id: Joi.number().integer().required(),
            unique_identifier: Joi.string().max(150).required(),
            data: Joi.array().items(Joi.object()).min(1).required(),
            created_by: Joi.string().max(255).required(),
            updated_by: Joi.string().max(255).required()
        })
    ).min(1).required()
}).unknown(true);

exports.handler = async (event, context, callback) => {
    console.log("Event Body", event.body);
    try {
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({ ...requestBody, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        conDB = await rds.createConnectionwithDB(value.userid, true);
        const timezone = await rds.getTimezone(conDB);
        const timeNow = await rds.formatTimezone(timezone, new Date());

        const contactIds = value.records.map(r => r.contact_id);
        const placeholders = contactIds.map(() => '?').join(',');
        const existing = await rds.getRecordFromRDS(conDB, `SELECT contact_id, form_id, data FROM CRM_Data WHERE contact_id IN (${placeholders})`, contactIds);
        const existingSet = new Set(existing.map(r => `${r.contact_id}_${r.form_id}`));

        const toInsert = value.records.filter(r => !existingSet.has(`${r.contact_id}_${r.form_id}`));
        const toUpdate = value.records.filter(r => existingSet.has(`${r.contact_id}_${r.form_id}`));

        if (toInsert.length > 0) {
                const sql = `INSERT INTO CRM_Data (contact_id, queue_id, form_id, unique_identifier, data, created_by, created_date) VALUES ${toInsert.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(',')}`;
                const values = toInsert.flatMap(r => [r.contact_id, r.queue_id, r.form_id, r.unique_identifier, JSON.stringify(r.data), r.created_by, timeNow]);
                await rds.getRecordFromRDS(conDB, sql, values);
            }

            const existingDataMap = {};
            existing.forEach(e => {
                existingDataMap[`${e.contact_id}_${e.form_id}`] = typeof e.data === 'string' ? JSON.parse(e.data) : (e.data || []);
            });

            for (const r of toUpdate) {
                const existingData = existingDataMap[`${r.contact_id}_${r.form_id}`];
                const mergedData = Array.isArray(existingData) ? [...existingData] : [];

                r.data.forEach(incomingSection => {
                    const idx = mergedData.findIndex(s => s.sectionId === incomingSection.sectionId);
                    if (idx !== -1) {
                        mergedData[idx] = { ...mergedData[idx], ...incomingSection };
                    } else {
                        mergedData.push(incomingSection);
                    }
                });

                await rds.getRecordFromRDS(conDB,
                    `UPDATE CRM_Data SET data = ?, unique_identifier = ?, updated_by = ?, updated_date = ? WHERE contact_id = ? AND form_id = ?`,
                    [JSON.stringify(mergedData), r.unique_identifier, r.updated_by, timeNow, r.contact_id, r.form_id]
                );
            }

        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "CRM data saved successfully.", {
            inserted: toInsert.length,
            updated: toUpdate.length
        });
    } catch (error) {
        console.log("Error while saving CRM Data:", { error, body: event.body });
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    } finally {
        if (conDB) await rds.endConnection(conDB);
    }
};
