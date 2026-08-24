const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log({ event });
    const UserId = (event.headers && (event.headers.userid || event.headers.Userid));
    
    const schema = Joi.object().keys({
        Id: Joi.number().required(),
        EmailAddress: Joi.string().required(),
        UpdatedBy: Joi.string().required()
        });
        
    const data = JSON.parse(event.body);
    console.log({data});
    const Id = event.pathParameters.id;
    const EmailAddress = data.EmailAddress;
    const UpdatedBy = data.UpdatedBy;
    
    const values = schema.validate({...data});
        if (values.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
        }

    // eslint-disable-next-line prefer-const
    let response = rds.response;

    if (!validateEmail(EmailAddress)) {
        return {
            statusCode: 400,
            body: 'Invalid email format. Please enter a valid email address',
        };
    }

    const conDB = await rds.createConnectionwithDB(UserId, true);
    try {
        
        const query = `SELECT * FROM ForwardedEmailAddresses WHERE Id = ? AND IsDeleted = 0`;
        const result = await rds.getRecordFromRDS(conDB, query, [Id]);

        if (result && result.length > 0) {
            
            const updatequery = `UPDATE ForwardedEmailAddresses SET EmailAddress = ?, UpdatedBy = ?, UpdatedDate = CURRENT_TIMESTAMP WHERE Id = ? AND IsDeleted = 0`;
            const dbResult = await rds.getRecordFromRDS(conDB, updatequery, [EmailAddress, UpdatedBy, Id]);

            if (dbResult) {
                response.statusCode = 200;
                response.body = JSON.stringify({ message: "Email Address Updated Successfully!" });
            } else {
                response.statusCode = 500;
                response.body = JSON.stringify({ message: `Failed to update record with ID: ${Id}` });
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

function validateEmail(email) {
    const regexp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regexp.test(email);
}
