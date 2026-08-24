import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

export const handler = async (event, context, callback) => {
  try {
    const data = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    const schema = Joi.object({
      id: Joi.number().required(),
      version_number: Joi.string().required(),
      status: Joi.string().valid("Released", "Coming_Soon").required(),
      published_at: Joi.date().optional().allow(null),
    });

    const { error, value } = schema.validate(data);
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload provided.",
        error.details
      );
    }

    const { id, version_number, status, published_at } = value;

    const updates = [];
    const params = [];

    updates.push("version_number = ?");
    params.push(version_number);

    if (status !== undefined) {
      updates.push("status = ?");
      params.push(status);
    }

    if (published_at !== undefined) {
      updates.push("published_at = ?");
      params.push(published_at);
    }

    params.push(id);

    const sql = `UPDATE UserAccounts.releases SET ${updates.join(
      ", "
    )} WHERE id = ?`;
    const userAccountsDB = await rds.createConnectionwithDB("omningage", false);
    await rds.getRecordFromRDS(userAccountsDB, sql, params);

    await rds.endConnection(userAccountsDB);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Release updated successfully."
    );
  } catch (error) {
    console.error("Error in updateRelease lambda:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error.",
      error
    );
  }
};