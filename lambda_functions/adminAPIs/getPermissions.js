const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
    try {
        const schema = Joi.object({
            userid: Joi.string().required()
        }).unknown(true);

        const { error, value } = schema.validate(event.headers);

        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid headers provided.",
                error.details
            );
        }

        const result = await getPermissions(value.userid);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Permissions retrieved successfully.",
            result
        );
    } catch (error) {
        console.error("Error fetching permissions:", error);
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.EXCEPTION,
            rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
            "Internal server error."
        );
    }
};

const getPermissions = async (userId) => {
    try {
        const query = `
    SELECT 
      Id as permissionId,
      Name as permissionName,
      Description as permissionDescription
    FROM Permissions`;

        const conDB = await rds.createConnectionwithDB(userId, true);
        const permissions = await rds.getRecordFromRDS(conDB, query, []);
        await rds.endConnection(conDB);

        return permissions;
    } catch (error) {
        console.error("Error fetching permissions from DB:", { error, userId });
        throw error;
    }
};

