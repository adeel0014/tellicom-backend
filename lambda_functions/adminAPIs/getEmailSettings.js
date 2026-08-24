const rds = require("rds");
const Joi = require("rds/node_modules/joi");


exports.handler = async (event, context, callback) => {
  try {
    
    const schema = Joi.object({
      userid: Joi.string().required(),
    }).unknown(true);

    const { error, value } = schema.validate({ ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }
    const { userid } = value;
    const conDB = await rds.createConnectionwithDB(userid, true);


    const SQL = `SELECT * FROM Email_Config`;
    let EmailConfig = await rds.getRecordFromRDS(conDB, SQL, []);

    await rds.endConnection(conDB);
    
    const response = {
      // headers,
      statusCode: 200,
      body: EmailConfig[0],
    };
    return response;
  }
  catch (err) {
    console.log("Error in getting email settings:", {err, userId: event.headers?.userid || null});
    const response = {
      statusCode: 200,
      err,
    };
    return response;
  }

};
