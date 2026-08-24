import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

export const handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      release_id: Joi.number().integer().optional(),
      type: Joi.string().valid("bug", "feature", "improvement").optional(),
      title: Joi.string().max(255).optional(),
      draft_text: Joi.string().optional(),
      status: Joi.string().valid("Coming_Soon", "Released").optional(),
      is_published: Joi.boolean().optional(),
      published_at: Joi.date().optional(),
    });

    let requestBody;
    try {
      requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    } catch (parseError) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid JSON format in request body."
      );
    }

    const { error, value } = schema.validate(requestBody);

    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid request data provided.",
        error.details
      );
    }

    return await createReleaseItem(value, callback);

  } catch (error) {
    console.error("Error in createReleaseItem lambda:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};

async function createReleaseItem(value, callback) {
  try {
    const {
      release_id,
      type,
      title,
      draft_text,
      status,
      is_published,
      published_at,
    } = value;

    const sql = `INSERT INTO release_items (release_id, type, title, draft_text, status, is_published, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)`;
    const fields = [
      release_id,
      type,
      title,
      draft_text || null,
      status,
      is_published || false,
      published_at || null,
    ];

    const conDB = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(conDB, sql, fields);
    await rds.endConnection(conDB);

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.CREATED_201,
      "Release item created successfully.",
      { id: result.insertId, release_id: value.release_id }
    );
  } catch (error) {
    console.error("Error in createReleaseItem function:", error);
    throw error;
  }
}
