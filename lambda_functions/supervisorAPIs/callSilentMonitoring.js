const { ConnectClient, MonitorContactCommand } = require("@aws-sdk/client-connect");
const CryptoJS = require("rds/node_modules/crypto-js");
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    let responseSet = {};
    try {
        console.log(event)
        const schema = Joi.object().keys({
            contactId: Joi.string().required(),
            userName: Joi.string().required(),
            agentId: Joi.string().required()
        }).unknown(false);

        let body = JSON.parse(event.body);
        body["agentId"] = event["requestContext"]["authorizer"]["agentId"];
        const values = schema.validate(body);
        if (values.error) {
            console.log('Joi Validation Error : ',values.error);
            const headers = {
                "Access-Control-Allow-Origin": "*", // Required for CORS support to work
                "Access-Control-Allow-Credentials": true // Required for cookies, authorization headers with HTTPS
            }
            responseSet.headers = headers;
            responseSet.statusCode = 400;
            responseSet.body = JSON.stringify({
                status: "fail"
            });
            return responseSet;
        }
        console.log(event);
        const UserId = event.headers.userid || event.headers.Userid;
        const Instanceid = event.headers.instanceid;
        let client;
        console.log('Instanceid from header', Instanceid)

        const responseForCrossAccountRole = await rds.getTokenForCrossRoleAccount(UserId, 'Agent', 3600);
        if(responseForCrossAccountRole.stsResp){
            console.log('CROSS ACCOUNT ROLE FOUND');
            const { stsResp } = responseForCrossAccountRole;
            client = new ConnectClient({
                region: responseForCrossAccountRole.Region,
                credentials: {
                    accessKeyId: stsResp.Credentials.AccessKeyId,
                    secretAccessKey: stsResp.Credentials.SecretAccessKey,
                    sessionToken: stsResp.Credentials.SessionToken,
                }
            });
        } else {
            console.log('CROSS ACCOUNT ROLE NOT FOUND');
            client = new ConnectClient();
        }

        console.log({body}); 
        const { contactId, agentId } = body;
        console.log('contactId from body', contactId)
        let aesDecryptForInstance = CryptoJS.AES.decrypt(Instanceid, 'awslambda-aes-encryption-key');
        let InstanceId = aesDecryptForInstance.toString(CryptoJS.enc.Utf8);
        
        const params = {
            ContactId: contactId,
            /* required */
            InstanceId: InstanceId,
            /* required */
            UserId: agentId,
            /* required */
            AllowedMonitorCapabilities: ["SILENT_MONITOR", "BARGE"]
        };
        console.log({ params });
        let command;

        command = new MonitorContactCommand(params);
        console.log({ command });
        const response = await client.send(command);
        console.log({ response });

        const headers = {
            "Access-Control-Allow-Origin": "*", // Required for CORS support to work
            "Access-Control-Allow-Credentials": true // Required for cookies, authorization headers with HTTPS
        }
        responseSet = {
            headers,
            statusCode: 200,
            body: JSON.stringify({ status: "success" }),
        };
    }
    catch (err) {
        console.log(err)
        const headers = {
            "Access-Control-Allow-Origin": "*", // Required for CORS support to work
            "Access-Control-Allow-Credentials": true // Required for cookies, authorization headers with HTTPS
        }
        responseSet = {
            headers,
            statusCode: 400,
            body: JSON.stringify({ status: "fail" }),
        };
    }
    console.log({ responseSet })
    return responseSet;
};
