
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log({ event });
  let response = rds.response;
  const userId = event.headers.userid ;
  let agentId = event.requestContext.authorizer.agentId;
  let conDB;
   try {
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

    // Validate request body
    const schema = Joi.object({
      suggestionId: Joi.string().optional(),
      helpFull: Joi.string().valid('0', '1').optional(),
      notHelpFull: Joi.string().valid('0', '1').optional(),
      confidenceLevel: Joi.string().required(),
      isEdited: Joi.string().valid('0', '1').default('0'),
      contactId: Joi.string().required(),
      channel: Joi.string().required()
    });

    const { error, value } = schema.validate(body);
    
    if (error) {
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid payload provided.",
        error.details
      );
    }
    conDB = await rds.createConnectionwithDB(userId, true);

    // Save to database
    const insertQuery = `
      INSERT INTO AISuggestions 
      (userId, helpFull, notHelpFull, confidenceLevel, isEdited, createdAt, updatedAt, contactId, suggestionId, channel)
      VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?, ?, ?)
    `;
    const params = [
      agentId,
      parseInt(value.helpFull || '0'),
      parseInt(value.notHelpFull || '0'),
      value.confidenceLevel,
      parseInt(value.isEdited || '0'),
      value.contactId,
      value.suggestionId || null,
      value.channel || null
    ];

    const result = await rds.getRecordFromRDS(conDB, insertQuery, params);
    await rds.endConnection(conDB);
    
    response.statusCode = 200;
    response.body = JSON.stringify({
      message: "Suggestion saved successfully",
      id: result.insertId,
    });
    callback(null, response);

  } catch (error) {
    console.log("Error saving suggestion:", { error, event });
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify({
      message: "Internal Server Error",
      error: error.message
    });
    callback(null, response);
  }
};