import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

export const handler = async (event, context, callback) => {
  try {
    const data =
      typeof event.body === "string" ? JSON.parse(event.body) : event.body;

    const schema = Joi.object({
      version_number: Joi.string().required(),
      status: Joi.string().required().valid("Released", "Coming_Soon"),
      published_at: Joi.date().required(),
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

    const { version_number, status, published_at } = value;

    const sql = `INSERT INTO UserAccounts.releases (version_number, status, published_at) VALUES (?, ?, ?)`;
    const userAccountsDB = await rds.createConnectionwithDB("omningage", false);
    await rds.getRecordFromRDS(userAccountsDB, sql, [
      version_number,
      status || null,
      published_at || null,
    ]);

    await rds.endConnection(userAccountsDB);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.CREATED_201,
      "Release created successfully."
    );
  } catch (error) {
    console.error("Error in createRelease lambda:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error.",
      error
    );
  }
};