import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

export const handler = async (event, context, callback) => {
    let conDB;
    try {
        const schema = Joi.object({
            data_type: Joi.string().valid('releases', 'release_items').default('release_items')
        });

        const queryParams = event.queryStringParameters || {};
        const { error, value } = schema.validate(queryParams);
        
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid query parameters provided.",
                error.details
            );
        }

        conDB = await rds.createConnectionwithDB('omningage', false);
        
        if (value.data_type === 'releases') {
            return await getReleases(conDB, callback);
        } else {
            return await getReleaseItems(conDB, callback);
        }

    } catch (error) {
        console.error("Error in getReleaseItems lambda:", { error, event });
        if (conDB) await rds.endConnection(conDB);
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    } finally {
        if (conDB) await rds.endConnection(conDB);
    }
};

async function getReleases(conDB, callback) {
    const sql = `SELECT id, version_number, title, status, published_at, created_at FROM releases ORDER BY created_at DESC`;
    const releases = await rds.getRecordFromRDS(conDB, sql, []);

    return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "Releases fetched successfully.",
        {
            data: releases,
            total_records: releases.length
        }
    );
}

async function getReleaseItems(conDB, callback) {
    const sql = `SELECT ri.id, ri.release_id, ri.type, ri.title, ri.draft_text, ri.published_text, r.status, ri.is_published, ri.created_at, ri.published_at, r.version_number, r.title as release_title FROM release_items ri LEFT JOIN releases r ON ri.release_id = r.id ORDER BY ri.created_at DESC`;
    const releaseItems = await rds.getRecordFromRDS(conDB, sql, []);

    // Get unique version numbers
    const versionSql = `SELECT DISTINCT version_number FROM releases ORDER BY created_at DESC`;
    const versions = await rds.getRecordFromRDS(conDB, versionSql, []);

    return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "Release items fetched successfully.",
        {
            data: releaseItems,
            versions: versions.map(v => v.version_number),
            total_records: releaseItems.length
        }
    );
}