import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const rds_response = rds.response;

export const handler = async (event) => {
    let conDB;
    try {
        let requestBody;
        try {
            requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        } catch (parseError) {
            return response(400, "Invalid JSON format in request body.", rds_response);
        }
        console.log("Request body:", requestBody);

        const itemSchema = Joi.object({
            id: Joi.number().integer().required(),
            type: Joi.string().valid('bug', 'feature', 'improvement').optional(),
            title: Joi.string().max(255).optional(),
            draft_text: Joi.string().optional(),
            published_text: Joi.string().optional(),
            status: Joi.string().valid('Coming_Soon', 'Released').optional(),
            is_published: Joi.boolean().optional(),
            published_at: Joi.date().optional().allow(null,""),
            release_id: Joi.number().integer().optional(),
            associate_new_release: Joi.object({
                version: Joi.string().required(),
                release_date: Joi.date().optional(),
            }).optional()
        });

        const schema = Joi.array().items(itemSchema).min(1);

        const { error, value } = schema.validate(requestBody);
        if (error) return response(422, "Invalid request data provided.", rds_response);

        conDB = await rds.createConnectionwithDB('omningage', false);
        return await processUpdates(conDB, value);

    } catch (error) {
        console.error("Error in updateReleaseItem lambda:", { error, event });
        const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
            message: "Internal Server Error.",
            statusCode: 500
        };
        return response(statusCode, message, rds_response);
    } finally {
        if (conDB) await rds.endConnection(conDB);
    }
};

function response(status, message, response) {
    response.statusCode = status;
    response.body = typeof message === "string" 
        ? JSON.stringify({ message }) 
        : JSON.stringify(message);
    return response;
}

async function createNewRelease(conDB, associate_new_release) {
    const insertReleaseSql = `INSERT INTO releases (version_number, title, status, published_at, created_at) VALUES (?, ?, ?, ?, ?)`;
    const releaseFields = [
        associate_new_release.version,
        associate_new_release.description || null,
        'coming_soon',
        associate_new_release.release_date || null,
        new Date().toISOString()
    ];
    const releaseResult = await rds.getRecordFromRDS(conDB, insertReleaseSql, releaseFields);
    return releaseResult.insertId;
}

async function handlePublishedText(conDB, id, updateData) {
    if (updateData.is_published === true && !updateData.published_text) {
        const currentData = await rds.getRecordFromRDS(conDB, 
            'SELECT draft_text FROM release_items WHERE id = ?', [id]);
        if (currentData.length > 0 && currentData[0].draft_text) {
            updateData.published_text = currentData[0].draft_text;
        }
    }
}

function applyPublishLogic(updateData) {
    if (updateData.hasOwnProperty('is_published')) {
        updateData.published_at = updateData.is_published ? new Date().toISOString() : null;
    }
    if (updateData.status === 'Released' && updateData.draft_text && !updateData.published_text) {
        updateData.published_text = updateData.draft_text;
    }
}

async function executeUpdate(conDB, id, updateData) {
    const fields = Object.keys(updateData);
    const values = Object.values(updateData);
    const setClause = fields.map(f => f + ' = ?').join(', ');
    const sql = 'UPDATE release_items SET ' + setClause + ' WHERE id = ?';
    console.log(sql);
    const result = await rds.getRecordFromRDS(conDB, sql, [...values, id]);
    return { id, updated: result.affectedRows > 0, new_release_id: updateData.release_id };
}

async function processUpdates(conDB, items) {
    await conDB.promise().beginTransaction();
    
    try {
        const results = [];

        for (const item of items) {
            const { id, associate_new_release, ...updateData } = item;

            if (Object.keys(updateData).length === 0 && !associate_new_release) continue;

            if (associate_new_release) {
                updateData.release_id = await createNewRelease(conDB, associate_new_release);
            }

            await handlePublishedText(conDB, id, updateData);
            applyPublishLogic(updateData);

            if (Object.keys(updateData).length > 0) {
                results.push(await executeUpdate(conDB, id, updateData));
            } else {
                results.push({ id, updated: false, new_release_id: null });
            }
        }

        await conDB.promise().commit();
        
        const successCount = results.filter(r => r.updated).length;
        return response(200, {
            message: `${successCount} release items updated successfully.`,
            data: { updated_count: successCount, results }
        }, rds_response);

    } catch (error) {
        if (conDB?.connection?.state !== 'disconnected') {
            await conDB.promise().rollback();
        }
        throw error;
    }
}