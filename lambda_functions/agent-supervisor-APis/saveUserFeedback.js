const rds = require("rds");
const jwt = require("rds/node_modules/jsonwebtoken");
const Joi = require("rds/node_modules/joi");
 
 
exports.handler = async (event, context, callback) => {
    let conDB, userAccountsDB;
    try {
        const UserId = event.headers.userid || event.headers.Userid;
        const token = event.headers.bearer;
        const customerId = rds.decrypt(UserId);
     
 
        const decoded = jwt.decode(token);
        const agentId = decoded.agentId;
        const data = JSON.parse(event.body);
 
        const schema = Joi.object({
            FeedbackScore: Joi.number().valid(-1, 0, 1).optional().allow(null),
            ReleaseVersion: Joi.string().max(10).optional().allow("",null),
            UserComments: Joi.string().max(256).optional().allow("", null),
            DoNotShowMeAgain: Joi.boolean().optional().allow(null),
            RemindMeLater: Joi.boolean().optional().allow(null),
            releaseId: Joi.number().optional(),
            releaseItemId: Joi.number().optional(),
            itemType: Joi.string().optional()
        });
 
        const { error, value } = schema.validate(data);
        if (error) {
            return rds.apiErrorResponse(
                callback,
                rds.apiResponseTypes.ERRORS,
                rds.apiResponseCodes.UNPROCESSABLE_422,
                "Invalid payload or headers provided.",
                error.details
            );
        }
 
        const {
            FeedbackScore,
            ReleaseVersion,
            UserComments,
            DoNotShowMeAgain,
            RemindMeLater,
            releaseId,
            releaseItemId,
            itemType
        } = value;
 
        conDB = await rds.createConnectionwithDB(UserId, true);
        userAccountsDB = await rds.createConnectionwithDB('omningage', false);
       
        // Get agent name from database
        const agentName = await getAgentName(conDB, agentId);
       
        if (FeedbackScore !== null && FeedbackScore !== undefined) {
            const field = [
                agentId,
                ReleaseVersion,
                FeedbackScore,
                UserComments || "",
                customerId,
                agentName,
                releaseId || null,
                releaseItemId || null,
                itemType || null
            ];
            await AddFeedback(userAccountsDB, field);
        }
 
        await updateUserSettings({
            conDB,
            DoNotShowMeAgain,
            RemindMeLater,
            FeedbackGiven: FeedbackScore !== null && FeedbackScore !== undefined,
            UserId: agentId
        });
        await rds.endConnection(conDB);
        await rds.endConnection(userAccountsDB);
        await clearcache();

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            "Feedback Submitted Successfully."
        );
    } catch (error) {
        if (conDB) await rds.endConnection(conDB);
        if (userAccountsDB) await rds.endConnection(userAccountsDB);
        console.error("Error in SaveUserFeedback lambda:", { error, event });
        const { message, statusCode } = rds.awsApiErrorMap[error.name] || {
            message: "Internal Server Error.",
            statusCode: rds.apiResponseCodes.SERVER_ERROR_500
        };
        return rds.apiErrorResponse(
            callback,
            rds.apiResponseTypes.ERRORS,
            statusCode,
            message,
            error
        );
    }
};
async function clearcache() {
    try {
        const client = await rds.getCacheConnection(process.env.cacheURL);
        await client.del("CustomerAgentsList");
        await client.quit();
    } catch (error) {
        console.log("Error while clearing cache:", error);
    }
}

async function AddFeedback(userAccountsDB, field) {
    try {
        const createFeedbackQuery = `
            INSERT INTO UserAccounts.UserFeedback (UserId, ReleaseVersion, FeedbackScore, UserComments, CustomerId, AgentName, ReleaseId, ReleaseItemId, TargetType)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        await rds.getRecordFromRDS(userAccountsDB, createFeedbackQuery, field);
    }
    catch (error) {
        console.log("Error while adding feedback:", { error, field });
        throw error;
    }
}
 
async function getAgentName(conDB, agentId) {
    try {
        const sql = `SELECT CONCAT(FirstName, ' ', LastName) as AgentName FROM Users WHERE UserId = ?`;
        const result = await rds.getRecordFromRDS(conDB, sql, [agentId]);
        return result.length > 0 ? result[0].AgentName : null;
    }
    catch (error) {
        console.log("Error while getting agent name:", { error, agentId });
        return null;
    }
}
 


async function updateUserSettings({ conDB, DoNotShowMeAgain, RemindMeLater, FeedbackGiven, UserId }) {
    try {
        const fields = [];
        const updates = [];
        const timezone = await rds.getTimezone(conDB);
 
        if(DoNotShowMeAgain){
            updates.push('ShowFeedback = ?');
            fields.push(false);
        }
 
        if(RemindMeLater){
            updates.push('ExpectedFeedbackDate = ?');
            const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
            const expectedFeedbackDate = await rds.formatTimezone(timezone, sevenDaysFromNow);
            fields.push(expectedFeedbackDate);
        }
 
        if (FeedbackGiven) {
            updates.push('FeedbackSubmitted = ?');
            fields.push(true);
        }
 
        const updatedAt = await rds.formatTimezone(timezone, new Date());
        updates.push('UpdatedAt = ?');
        fields.push(updatedAt);
 
 
        fields.push(UserId);
 
        const updateSQLQuery = `
            UPDATE User_Setting
            SET ${updates.join(', ')}
            WHERE UserId = ?
        `;
 
        console.log("Update User_Setting with fields:", fields);
        await rds.getRecordFromRDS(conDB, updateSQLQuery, fields);
    }
    catch (error) {
        console.log("Error while updating user settings:", { error });
        throw error;
    }
}
 