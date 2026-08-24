/* eslint-disable no-undef */
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const jwt = require("rds/node_modules/jsonwebtoken");

exports.handler = async (event, context, callback) => {
    console.log("event body & headers: ", { ...event.body, ...event.headers });
    try {
        const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        // validation
        const schema = Joi.object().keys({
            userid: Joi.string().required(),
            agentARN: Joi.string().required()
        }).unknown(true);
        const { error, value } = schema.validate({ ...body, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
        }
        const validationResp = await validateAgentARN(value);

        if (validationResp.isValid) {
            const jwtSecretKey = process.env.JWT_SECRET_KEY;
            const jwtData = {
                userId: value.userid,
                userName: validationResp.userName,
                agentId: validationResp.agentId,
                role: validationResp.role,
                hierarchyId: validationResp.hierarchyId,
                time: Date()
            };
            const token = jwt.sign(jwtData, jwtSecretKey, { expiresIn: '12h' });
            rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200,
                "User logged in successfully.", { accessToken: token, expiresIn: '12h' });
        }else if(validationResp.message === "INVALID_ARN"){
            console.error('Invalid agent ARN provided: ', value.agentARN);
            rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, 400, "INVALID_CREDENTIALS");
        } else if (validationResp.message === "USER_NOT_FOUND") {
            console.log('Agent not found in DB. AgentId: ', validationResp.agentId);
            rds.apiErrorResponse(callback, rds.apiResponseTypes.FLAG, 404, "USER_NOT_FOUND");
        }
    }
    catch (error) {
        console.log("Error While Agent Login:", error);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};


const validateAgentARN = async (values) => {
    try {
        // extract region, instanceId and agentId from ARN
        const [, region, instanceId, agentId] = values.agentARN.match(
            /^arn:aws:connect:([a-z0-9-]+):\d{12}:instance\/([a-z0-9-]{36})\/agent\/([a-z0-9-]{36})$/
        ) || [];
        if (!region || !instanceId || !agentId) {
            console.log("Invalid ARN format:", values.agentARN);
            return { isValid: false, message: "INVALID_ARN" };
        }
        // validate region and instanceId from secrets manager
        const decryptUserId = rds.decrypt(values.userid);
        let secretManagerValues = JSON.parse(await rds.getSecret(decryptUserId, "Agent"));
        if (typeof secretManagerValues === "string") {
            secretManagerValues = JSON.parse(secretManagerValues);
        }

        if (secretManagerValues.Region !== region || secretManagerValues.ConnectInstanceId !== instanceId) {
            console.log("Agent ARN details did not match in Secret Manager. Values: ",secretManagerValues);
            return { isValid: false, message: "INVALID_ARN" };
        }
        // validate agentId from Database
        const query = `SELECT u.UserName, u.UserHierarchyGroupId, spm.OmningageRole 
                    FROM (SELECT UserId, UserName, UserHierarchyGroupId, SecurityProfileIds 
                    FROM Users WHERE UserId = ? AND isDeleted = 0 LIMIT 1) u
                    JOIN SecurityProfileMappings spm
                    ON FIND_IN_SET(spm.SecurityProfileId, u.SecurityProfileIds) > 0;`;
        const conDB = await rds.createConnectionwithDB(values.userid, true);
        const result = await rds.getRecordFromRDS(conDB, query, [agentId]);
        await rds.endConnection(conDB);
        if (result?.length) {
            const role = extractUserRole(result);
            return { 
                isValid: true, 
                agentId: agentId, 
                userName: result[0].UserName, 
                role: role, 
                hierarchyId: result[0].UserHierarchyGroupId 
            };
        } else {
            return { 
                isValid: false, 
                agentId: agentId, 
                message: "USER_NOT_FOUND" 
            };
        }
    } catch (error) {
        console.error("Error in validating ARN:", error);
        throw error;
    }
};

const extractUserRole = (agentDetails) => {
    if (agentDetails.length === 1) return agentDetails[0].OmningageRole;
    return agentDetails.some(d => d.OmningageRole === 'Supervisor')
        ? 'Supervisor'
        : agentDetails[0].OmningageRole;
};