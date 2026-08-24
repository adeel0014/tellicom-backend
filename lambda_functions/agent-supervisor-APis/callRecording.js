const rds = require("rds");
const joi = require("rds/node_modules/joi");
const CryptoJS = require("rds/node_modules/crypto-js");
const { ConnectClient,
    StartContactRecordingCommand,
    StopContactRecordingCommand,
    SuspendContactRecordingCommand,
    ResumeContactRecordingCommand
} = require("@aws-sdk/client-connect");

let client;
let instanceId; 
let contactId;
let initialContactId;

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("Event Body:", event.body);
    const response = rds.response;
    try {
        const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
        const schema = joi.object().keys({
            userid: joi.string().required(),
            operation: joi.string().required(),
            ContactId: joi.string().required(),
            InitialContactId: joi.string().required(),
        }).unknown(true);
        const { error, value } = schema.validate({ ...body, ...event.headers });
        if (error) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
        }
        // Extract and decrypt instance ID
        instanceId = await extractInstanceId(value);
        if (!instanceId) {
            console.log("Unable to extract Instance ID.");
            throw new Error("Unable to extract and decrypt instance ID");
        }
        await getConnectClient(value.userid);

        contactId = value.ContactId;
        initialContactId = value.InitialContactId;
        if (value.operation === 'START') {
            await startContactRecording("ALL");
        }
        else if (value.operation === 'STOP') {
            await stopContactRecording();
        }
        else if (value.operation === 'PAUSE') {
            await suspendContactRecording();
        }
        else {
            await resumeContactRecording();
        }
        response.statusCode = 200;
        response.body = JSON.stringify({
            message: "success",
            operation: value.operation
        })
        callback(null, response);
    }
    catch (error) {
        console.log("Error in call recording", error);
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};

async function startContactRecording(voiceRecordingTrack) {
    try {
        const config = {
            VoiceRecordingTrack: voiceRecordingTrack
        };
        const params = {
            InstanceId: instanceId,
            ContactId: contactId,
            InitialContactId: initialContactId,
            VoiceRecordingConfiguration: config
        };
        const command = new StartContactRecordingCommand(params)
        await client.send(command);
    } catch (error) {
        console.log("Error while starting Contact Recording:", error);
        throw error;
    }
}

async function stopContactRecording() {
    try {
        const params = {
            InstanceId: instanceId,
            ContactId: contactId,
            InitialContactId: initialContactId
        };
        const command = new StopContactRecordingCommand(params)
        await client.send(command);
    } catch (error) {
        console.log("Error while stopping Contact Recording:", error);
        throw error;
    }
}

async function suspendContactRecording() {
    try {
        const params = {
            InstanceId: instanceId,
            ContactId: contactId,
            InitialContactId: initialContactId
        };
        const command = new SuspendContactRecordingCommand(params)
        await client.send(command);
    } catch (error) {
        console.log("Error while suspending Contact Recording:", error);
        throw error;
    }
}

async function resumeContactRecording() {
    try {
        const params = {
            InstanceId: instanceId,
            ContactId: contactId,
            InitialContactId: initialContactId
        };
        const command = new ResumeContactRecordingCommand(params)
        await client.send(command);
    } catch (error) {
        console.log("Error while resuming Contact Recording:", error);
        throw error;
    }
}

const getConnectClient = async(userId) => {
    try {
      const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
      if (stsResponse?.stsResp) {
        const { stsResp } = stsResponse;
        client = new ConnectClient({
          region: stsResponse.Region,
          credentials: {
            accessKeyId: stsResp.Credentials.AccessKeyId,
            secretAccessKey: stsResp.Credentials.SecretAccessKey,
            sessionToken: stsResp.Credentials.SessionToken,
          },
        });
      } else {
        console.log('UNABLE TO FETCH CROSS ROLE ACCOUNT DETAILS');
        client = new ConnectClient({ region: stsResponse?.Region });
      }
    } catch (error) {
      console.log("Error while getting Connect Client:", error);
    }
  };

const extractInstanceId = async (value) => {
    try {
        if (value.instanceid) {
            let connectInstanceId = CryptoJS.AES.decrypt(value.instanceid, 'awslambda-aes-encryption-key');
            connectInstanceId = connectInstanceId.toString(CryptoJS.enc.Utf8);
            return connectInstanceId;
        } else {
            const userId = rds.decrypt(value.userid);
            const secretString = JSON.parse(await rds.getSecret(userId, "Agent"));
            return secretString.ConnectInstanceId;
        }
    } catch (error) {
        console.log("Error in extractAndDecryptInstanceId", error);
        throw error;
    }
};