const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log({ event });
    
    const schema = Joi.object().keys({
        id: Joi.string().required()
        });

    const UserId = (event.headers && (event.headers.userid || event.headers.Userid));
    const Id = event.pathParameters.id;
    const values = schema.validate({...event.pathParameters});
        if (values.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
        }
    // eslint-disable-next-line prefer-const
    let response = rds.response;

    const conDB = await rds.createConnectionwithDB(UserId, true);
    try {
        
        const query = `SELECT * FROM ForwardedEmailAddresses WHERE Id = ? AND IsDeleted = 0`;
        const result = await rds.getRecordFromRDS(conDB, query, [Id]);

        if (result && result.length > 0) {
            
            const deletequery = `UPDATE ForwardedEmailAddresses SET IsDeleted = 1 WHERE Id = ?`;
            const deleteResult = await rds.getRecordFromRDS(conDB, deletequery, [Id]);

            if (deleteResult) {
                response.statusCode = 200;
                response.body = JSON.stringify({ message: "Email Address Deleted Successfully!"});
            } else {
                response.statusCode = 500;
                response.body = JSON.stringify({ message: `Failed to delete record with ID: ${Id}` });
            }
        } else {
            response.statusCode = 400;
            response.body = JSON.stringify({ message: `Record with ID: ${Id} does not exist or is already deleted` });
        }
    } catch (error) {
        console.error(error);
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    } finally {
        if (conDB) {
            await rds.endConnection(conDB);
        }
    }
    //return response; 
    callback(null, response);
};
