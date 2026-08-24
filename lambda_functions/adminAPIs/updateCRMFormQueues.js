const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

const schema = Joi.object({
    userid: Joi.string().required(),
    form_id: Joi.number().integer().positive().required(),
    queues: Joi.array().items(
        Joi.object({
            queue_id: Joi.string().max(255).required()
        })
    ).required()
}).unknown(true);

exports.handler = async (event, _context, callback) => {
    console.log("Event Body", event.body);
    try {
        const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const { error, value } = schema.validate({
            ...requestBody,
            ...event.queryStringParameters,
            ...event.headers
        });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
        }

        const incomingQueueIds = value.queues.map(q => q.queue_id);

        conDB = await rds.createConnectionwithDB(value.userid, true);

        // Verify the form exists and is not deleted
        const [form] = await rds.getRecordFromRDS(
            conDB,
            `SELECT id FROM CRM_Form WHERE id = ? AND is_deleted = 0`,
            [value.form_id]
        );
        if (!form) {
            await rds.endConnection(conDB);
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.NOT_FOUND_404, "CRM form not found.");
        }

        await conDB.promise().beginTransaction();
        try {
            // Fetch current associations for this form
            const existing = await rds.getRecordFromRDS(
                conDB,
                `SELECT queue_id FROM Crm_Form_Queues WHERE crm_form_id = ?`,
                [value.form_id]
            );
            const existingQueueIds = existing.map(r => r.queue_id);

            // Diff: what to add and what to remove
            const toAdd    = incomingQueueIds.filter(id => !existingQueueIds.includes(id));
            const toRemove = existingQueueIds.filter(id => !incomingQueueIds.includes(id));

            // Remove de-associated queues
            if (toRemove.length > 0) {
                const removePlaceholders = toRemove.map(() => '?').join(',');
                await rds.getRecordFromRDS(
                    conDB,
                    `DELETE FROM Crm_Form_Queues WHERE crm_form_id = ? AND queue_id IN (${removePlaceholders})`,
                    [value.form_id, ...toRemove]
                );
            }

            // Insert newly added queues
            if (toAdd.length > 0) {
                const insertPlaceholders = toAdd.map(() => '(?, ?)').join(',');
                const insertValues = toAdd.flatMap(qid => [value.form_id, qid]);
                await rds.getRecordFromRDS(
                    conDB,
                    `INSERT INTO Crm_Form_Queues (crm_form_id, queue_id) VALUES ${insertPlaceholders}`,
                    insertValues
                );
            }

            await conDB.promise().commit();
        } catch (dbError) {
            if (conDB?.connection?.state !== 'disconnected') {
                await conDB.promise().rollback();
            }
            throw dbError;
        }

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Queue associations updated successfully",
            null
        );
    } catch (error) {
        console.log("Error while updating CRM form queues:", { error, body: event.body });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
    }
};
