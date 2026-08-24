import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");

export const handler = async (event, context, callback) => {
  try {
    const sql = `SELECT id, version_number, status, published_at FROM UserAccounts.releases`;
    const userAccountsDB = await rds.createConnectionwithDB("omningage", false);
    const releases = await rds.getRecordFromRDS(userAccountsDB, sql, []);
    await rds.endConnection(userAccountsDB);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Releases retrieved successfully.",
      releases
    );
  } catch (error) {
    console.error("Error in getReleases lambda:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error.",
      error
    );
  }
};