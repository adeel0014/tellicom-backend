import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");

export const handler = async (event, context, callback) => {
    let conDB;
    try {
        const itemId = event.queryStringParameters?.id;
        
        if (!itemId) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.BAD_REQUEST_400,
                "ID is required."
            );
        }

        // Convert string to number
        const numericId = parseInt(itemId, 10);
        if (isNaN(numericId)) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.BAD_REQUEST_400,
                "ID must be a valid number."
            );
        }

        conDB = await rds.createConnectionwithDB('omningage', false);
        
        await conDB.promise().beginTransaction();
        
        try {
            const sql = `DELETE FROM release_items WHERE id = ?`;
            const result = await rds.getRecordFromRDS(conDB, sql, [numericId]);
            
            if (result.affectedRows > 0) {
                await conDB.promise().commit();
                return rds.apiSuccessResponse(
                    callback,
                    rds.apiResponseTypes.INFORMATION,
                    rds.apiResponseCodes.OK_200,
                    "Release item deleted successfully."
                );
            } else {
                await conDB.promise().rollback();
                return rds.apiErrorResponse(
                    callback,
                    rds.apiResponseTypes.ERRORS,
                    rds.apiResponseCodes.NOT_FOUND_404,
                    "Release item not found."
                );
            }
        } catch (dbError) {
            if (conDB?.connection?.state !== 'disconnected') {
                await conDB.promise().rollback();
            }
            throw dbError;
        }

    } catch (error) {
        console.error("Error in deleteReleaseItem lambda:", { error, event });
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