const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const stsClient = new STSClient();
const { ConnectClient, UpdateContactAttributesCommand } = require("@aws-sdk/client-connect");

exports.handler = async function (event, context, callback) {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("Event", event);

    let response = rds.response;
    try {
        let aesDecrypt = CryptoJS.AES.decrypt(event.headers.userid, 'awslambda-aes-encryption-key');
        const UserId = aesDecrypt.toString(CryptoJS.enc.Utf8);
        console.log({ UserId });
        let { InstanceId, client } = await stsImplementation(UserId);
        await updateContactAttribute(event, InstanceId, client);
        response.statusCode = 200;
        response.body = JSON.stringify({ message: "Attributes Pushed Successfully" });
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        
    }
    finally {                
        console.log("FINALLY RESPONSE", response);
        callback(null, response);
    }
};
async function updateContactAttribute(event, InstanceId, client) {
    event = JSON.parse(event["body"]);
    let contactId = event["ContactId"];
    let calltype, note;
    if (event.CallType) {
        calltype = event["CallType"];
    }

    if (event.ContactNote) {
        note = event["ContactNote"];
    }

    console.log("ContactId before the check", contactId);

    if (event["OriginalContactId"] !== null &&
        event["OriginalContactId"] != event["ContactId"]) {
        contactId = event["ContactId"];
    }

    console.log("ContactId after the check", contactId);

    let wrapup = [];
    let tag = [];

    console.log("WrapUp Length", event["WrapUp"]);
    console.log("Tag Length", event["Tag"]);

    if (event["WrapUp"].length > 0) {
        wrapup = event["WrapUp"];
    }

    if (event["Tag"].length > 0) {
        tag = event["Tag"];
    }
    let attr = {};

    attr[contactId] = JSON.stringify({
        WrapUpData: wrapup,
        Tag: tag,
        ContactNote: note,
        CallType: calltype,
    });

    const params = {
        Attributes: attr,
        InitialContactId: contactId,
        InstanceId: InstanceId,
    };
    const command = new UpdateContactAttributesCommand(params);
    console.log("command: ", command);

    const connectVar = await client.send(command);
    console.log("connectVar: ", connectVar);

}

async function stsImplementation(UserId) {
    let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    console.log({ sql_query });
    const con = await rds.createConnectionwithDB('omningage', false);
    const result = await rds.getRecordFromRDS(con, sql_query, [UserId]);
    await rds.endConnection(con);

    console.log("RESULT FOR CROSS ACCOUNT ROLE", result);
    const Region = result[0]?.Region;
    const InstanceId = result[0]?.AWSConnectNo;
    const Role = result[0]?.CrossAccountRole;

    let client;
    if (Role) {
        let stsParams = {
            RoleArn: Role,
            DurationSeconds: 3600,
            RoleSessionName: "cross-account-lambda-session", // any string
        };
        console.log({ stsParams });
        let stsCommand = new AssumeRoleCommand(stsParams);
        const stsResp = await stsClient.send(stsCommand);
        console.log({ stsResp });
        client = new ConnectClient({
            region: Region,
            credentials: {
                accessKeyId: stsResp.Credentials.AccessKeyId,
                secretAccessKey: stsResp.Credentials.SecretAccessKey,
                sessionToken: stsResp.Credentials.SessionToken,
            }
        });
        console.log({ client });
    }
    else {
        client = new ConnectClient({ region: Region });
    }
    return { InstanceId, client };
}

