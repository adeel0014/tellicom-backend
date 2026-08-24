const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");
const { ConnectClient, UpdateContactAttributesCommand, GetContactAttributesCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts")
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {

    console.log("Event", event);
    let { UserId, UserIdCon, InstanceARN, Feedback, ContactId, Comment, Address, Channel } = extractValues(event);
    console.log("feedback", Feedback)

    let response = rds.response;
    try {
        let { client, InstanceId, awsCustomerId } = await stsImplementation(UserId, InstanceARN);
        await updateContactAttribute(Feedback, ContactId, InstanceId, response, client);
        if (UserId && Comment) {
            console.log({ UserIdCon })
            let conn = await rds.createConnectionwithDB(awsCustomerId, false);
            let sql = `insert into Customer_Feedback_Comments (Address, Channel, Comment, ContactId, Feedback, UserId) values (?,?,?,?,?,?)`;
            let result = await rds.getRecordFromRDS(conn, sql, [Address, Channel, Comment, ContactId, Feedback, UserId]);
            await rds.endConnection(conn);
            console.log({ result })
        }
        response.statusCode = 200;
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
    }
    finally {
        callback(null, response);
    }
};
async function updateContactAttribute(Feedback, ContactId, InstanceId, response, client) {
    const params = {
        Attributes: {
            "Feedback": Feedback,
        },
        InitialContactId: ContactId,
        InstanceId: InstanceId
    };
    console.log("my params are: ", params)
    console.log("params: ", params);
    const command = new UpdateContactAttributesCommand(params);
    const connectVar = await client.send(command);
    console.log("connectVar", connectVar);

}

async function stsImplementation(UserId, instanceId) {
    let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ? || AWSConnectNo = ?`;
    console.log({ sql_query });

    const con = await rds.createConnectionwithDB('omningage', false);
    const result = await rds.getRecordFromRDS(con, sql_query, [UserId, instanceId]);
    await rds.endConnection(con);
    const awsCustomerId = result[0]?.AWSCustomerID;
    console.log({ awsCustomerId });
    const Region = result[0]?.Region;
    const Role = result[0]?.CrossAccountRole;
    const InstanceId = result[0]?.AWSConnectNo;
    let client;

    if (Role) {
        let stsParams = {
            RoleArn: Role,
            DurationSeconds: 3600,
            RoleSessionName: "cross-account-lambda-session", // any string
        };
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
    return { client, InstanceId, awsCustomerId };
}

function extractValues(event) {
    let InstanceARN;
    let body = JSON.parse(event.body);
    console.log({ body });
    let UserId = body['userid'];
    let UserIdCon = body['userid'];
    if (body['InstanceARN']) {
        InstanceARN = body['InstanceARN'];
        InstanceARN = InstanceARN.split('/')['1'];
        console.log({ InstanceARN });
    }
    let ContactId = body['ContactId'];
    let Feedback = body['Feedback'];
    let Comment = body['Comment'];
    let Address = body['Address'];
    let Channel = body['Channel'];
    if(Channel !== 'VOICE')
    {
        Channel = 'WEB'
    }

    if (UserId) {
        let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
        UserId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    }
    return { UserId, UserIdCon, InstanceARN, Feedback, ContactId, Comment, Address, Channel };
}
