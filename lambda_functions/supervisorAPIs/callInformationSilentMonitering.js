const { ConnectClient, GetContactAttributesCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");
const stsClient = new STSClient();

exports.handler = async (event, context, callback) => {
	console.log('Events:', event);
	let obj;
	obj = {
		status: "200",
	}
	try {
		let initialContactId = event.InitialContactId;
		const UserId = event.headers.userid || event.headers.Userid;
		let aesDecrypt;
		aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
		aesDecrypt = aesDecrypt.toString(CryptoJS.enc.Utf8);
		let connectClient;
		let con = await rds.createConnectionwithDB('omningage', false);
		let sql_query = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID from OmniCustomerDetails where AWSCustomerID = ?`;
		let result = await rds.getRecordFromRDS(con, sql_query, [aesDecrypt]);
		console.log({
			sql_query
		});
		let Region = result[0].Region;
		let Role = result[0].CrossAccountRole;
		let instanceId = result[0].AWSConnectNo;
		await rds.endConnection(con);

		if (Role) {
			console.log("INSIDE ROLE")
			let stsParams = {
				RoleArn: Role,
				DurationSeconds: 3600,
				RoleSessionName: "cross-account-lambda-session" // any string
			};
			console.log({
				stsParams
			});
			const stsCommand = new AssumeRoleCommand(stsParams);
			const stsResults = await stsClient.send(stsCommand);
			connectClient = new ConnectClient({
				region: Region,
				credentials: {
					accessKeyId: stsResults.Credentials.AccessKeyId,
					secretAccessKey: stsResults.Credentials.SecretAccessKey,
					sessionToken: stsResults.Credentials.SessionToken,
				}
			});
		} else {
			console.log("INSIDE  NOT ROLE")
			connectClient = new ConnectClient();
		}
		const params = {
			InitialContactId: initialContactId, /* required */
			InstanceId: instanceId /* required */
		};
		const command = new GetContactAttributesCommand(params);
		const method = await connectClient.send(command);
		console.log({
			method
		});
		let callingNumber = method.Attributes.callingNumber;
		let streamArn = method.Attributes.streamArn;
		obj.callingNumber = callingNumber;
		obj.streamArn = streamArn;
		
		let conDB = await rds.createConnectionwithDB(aesDecrypt, false);
		let sql = `SELECT * FROM Customer_Detail where PrimaryPhone = ?`;
		const field = [
			callingNumber
		]
		result = await rds.getRecordFromRDS(conDB, sql, field);
		console.log("result length " + result.length);
		if (result.length > 0) {
			obj.CustomerName = result[0].FirstName;
		} 
		else {
			obj.CustomerName = "";
		}
		await rds.endConnection(conDB);
		callback(null, obj);
	} catch (error) {
		console.log(JSON.stringify(error));
		callback(null, {
			statusCode: error.statusCode,
			body: error.toString(),
		});
	}
};