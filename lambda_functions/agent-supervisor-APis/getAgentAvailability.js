const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    let conDB, finalResponse;
    const response = rds.response;
    try {
        // payload Validation
        const schema = Joi.object().keys({
            agentId: Joi.string().required(),
        }).unknown(false);

        const agentId = event["requestContext"]["authorizer"]["agentId"];

        const payload = schema.validate({ agentId });
        if (payload.error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", payload.error.details);
        }
        const userId = event.headers.userid || event.headers.Userid;
        if (!userId) {
            console.log("User Id not provided!", userId);
            sendErrorResponse(response, callback);
            return
        }

        conDB = await rds.createConnectionwithDB(userId, true, 'IQ');

        const agentStats = await getAgentStats(conDB, payload.value.agentId);
        await rds.endConnection(conDB);

        if (!agentStats || agentStats == 0) {
            sendErrorResponse(response, callback);

        }
        else {
            const responseAgentStatsObject = [{
                Ready: parseInt(agentStats[0].Ready),
            },
            {
                NotReady: parseInt(agentStats[0].NotReady),
            },
            {
                WrapUp: parseInt(agentStats[0].Wrapup),
            },
            {
                Busy: parseInt(agentStats[0].BusyTime),
            }
            ];
            finalResponse = {
                AgentAvailibility: responseAgentStatsObject
            };

            response.statusCode = 200;
            response.body = JSON.stringify(finalResponse);
            callback(null, response);
        }

    }
    catch (error) {
        console.log("Error while getting agent availability stats:", { error, event: event.headers });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};

function sendErrorResponse(response, callback) {
    response.statusCode = 200;
    response.body = JSON.stringify({ message: "No data found" });
    callback(null, response);
}

async function getAgentStats(conDB, agentId) {
    const queryToFetchAgentAvailabilityData =
        ` SELECT UserId,UserName,TimeInRoutableState As Ready,TimeInNotRoutableState As NotReady, BusyTime, ACWTime As Wrapup from User_Event_Detail_Realtime 
        where UserId = ?`;
    const result = await rds.getRecordFromRDS(conDB, queryToFetchAgentAvailabilityData, [agentId]);
    return result;
}
