const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const client = new LambdaClient();
const rds = require('rds');

exports.handler = async (event, context, callback) => {
    try {

        let source_bucket = event.Records[0].s3.bucket.name;
        let con = await rds.createConnectionwithDB('omningage', false);
        let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where S3BucketName = ?`;
        let result = await rds.getRecordFromRDS(con, sql_query, [source_bucket]);
        let customerId = result[0].AWSCustomerID;
        await rds.endConnection(con);

        let condb = await rds.createConnectionwithDB(customerId, false);
        sql_query = `SELECT value FROM Admin_Configurations_V2 WHERE configName = 'ChatRedactionEnabled'`;
        result = await rds.getRecordFromRDS(condb, sql_query);
        let ChatRedactionEnabled = result[0].ChatRedactionEnabled;
        await rds.endConnection(condb);
        if (ChatRedactionEnabled == 1) {
            const params = {
                FunctionName: "Agent-eu1-" + process.env.stage + "-chatRedaction",
                InvocationType: "Event",
                Payload: Buffer.from(JSON.stringify(event))
            };
            const command = new InvokeCommand(params);
            await client.send(command);
        }
        else
            callback(null, {
                status: 200,
                body: "Function ran successfully",
            });

    }
    catch (error) {
        console.log("Error in chat Redaction permission check", error);
        callback(null, {
            statusCode: 501,
            body: error.toString(),
        });
    }

};
