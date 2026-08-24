const rds = require('rds');
const CryptoJS = require("rds/node_modules/crypto-js");
const { S3Client, DeleteObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const stsClient = new STSClient();
const sqs = new SQSClient();

exports.handler = async (event, context, callback) => {
	console.log('Events:', event);
	let { customerId, channel, recordingId, contactid, deletingReason, deletedby, threadId, auditParams } = extractValues(event);
	const con = await rds.createConnectionwithDB('omningage', false);
	const { result, s3 } = await stsImplementation(con, customerId);
	await rds.endConnection(con);
	const BucketName = result[0].S3BucketName;
	const conDB = await rds.createConnectionwithDB(customerId, false);
	const response = rds.response;
	const timezone = await rds.getTimezone(conDB);
	try {
		conDB.beginTransaction();
		const deletePayload = {channel, recordingId, BucketName, s3, contactid, deletingReason, deletedby, threadId};
		await deleteRecordings(conDB, timezone, deletePayload);
		conDB.commit();
		await rds.endConnection(conDB);
		response.statusCode = 200;
		response.body = JSON.stringify({
			message: "Data deleted sucessfully",
		});
		await sendAuditEventToSQS({ ...auditParams, timeNow: new Date().toISOString() });
		callback(null, response);
	}
	catch (error) {
		conDB.rollback();
		const connectionCheck = await rds.checkConnection(conDB);
		if (connectionCheck) {
			await rds.endConnection(conDB);
		}
		console.log("error occured: ", error);
		response.statusCode = error.statusCode || 500;
		response.body = JSON.stringify(error);
		console.log("Response:", response);
		callback(null, response);
	}
};

function extractValues(event) {
	const UserId = event.headers.userid || event.headers.Userid;
	let aesDecrypt;
	aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
	const customerId = aesDecrypt.toString(CryptoJS.enc.Utf8) || UserId;
	let body = event.body;
	if (typeof(event.body) == 'string') {
		body = JSON.parse(event.body)
	}
	const channel = body ? body['Channel'] : null;
	const contactid = body ? body['ContactId'] : null;
	const deletingReason = body ? body['DeletingReason'].replace(/'/g, "''") : null;
	const deletedby = body ? body['DeletedBy'] : null;
	const threadId = body ? body['ThreadId'] : null;
	const recordingId = body ? body['RecordingId'] : null;
	const auditParams = {
	    userid: UserId,
		ContactId: contactid,
		eventType: body?.EventType || body?.eventType,
		module: body?.Module || body?.module,
		subModule: body?.SubModule || body?.subModule,
		reason: body?.Reason || body?.reason,
		createdBy: body?.CreatedBy || body?.createdBy,
		configName: body?.ConfigName || body?.configName
	};
	return { customerId, channel, recordingId, contactid, deletingReason, deletedby, threadId, auditParams };
}

async function deleteRecordings(conDB, timezone, deletePayload) {
	const {channel, recordingId, BucketName, s3, contactid, deletingReason, deletedby, threadId} = deletePayload;
	const timeNow = await rds.formatTimezone(timezone, new Date());
	
	const channelHandlers = {
		"VOICE": () => handleVoiceRecordingDeletion({conDB, recordingId, BucketName, s3, contactid, deletingReason, deletedby, timezone}),
		"EMAIL": () => handleEmailRecordingDeletion({conDB, timezone, contactid, threadId, deletedby, deletingReason, timeNow}),
		"CHAT": () => handleChatRecordingDeletion({conDB, recordingId, BucketName, s3, contactid, deletingReason, deletedby, timezone})
	};
	
	const handler = channelHandlers[channel] || channelHandlers["CHAT"];
	await handler();
}

async function handleVoiceRecordingDeletion(params) {
	const {conDB, recordingId, BucketName, s3, contactid, deletingReason, deletedby, timezone} = params;
	const recordingKey = await extractRecordingLink(recordingId, conDB);
	if (recordingKey.length === 0) return;
	
	const key = fetchS3Key(recordingKey);
	await deleteRecordingFromS3(BucketName, key, s3);
	await deleteVoiceTranscripts(key, contactid, BucketName, s3);
	await updateTables(contactid, conDB, deletingReason, deletedby, timezone);
}

async function handleEmailRecordingDeletion(params) {
	const {conDB, timezone, contactid, threadId, deletedby, deletingReason, timeNow} = params;
	await processEmailTable({conDB, tableName: 'Call_Detail', contactid, timezone, threadId, deletedby, deletingReason, timeNow});
	await processEmailTable({conDB, tableName: 'Reporting_Call_Detail', contactid, timezone, threadId, deletedby, deletingReason, timeNow});
}

async function handleChatRecordingDeletion(params) {
	const {conDB, recordingId, BucketName, s3, contactid, deletingReason, deletedby, timezone} = params;
	const recordingKey = await extractRecordingLink(recordingId, conDB);
	if (recordingKey.length === 0) return;
	
	const key = fetchS3Key(recordingKey);
	await deleteRecordingFromS3(BucketName, key, s3);
	await updateTables(contactid, conDB, deletingReason, deletedby, timezone);
}

async function deleteVoiceTranscripts(key, contactid, BucketName, s3) {
	const { s3RecordingKey, redactedRecordingKey } = await fetchTranscriptKey(key, contactid, BucketName, s3);
	if (s3RecordingKey != null)
		await deleteRecordingFromS3(BucketName, s3RecordingKey, s3);
	if (redactedRecordingKey != null)
		await deleteRecordingFromS3(BucketName, redactedRecordingKey, s3);
}

async function processEmailTable(params) {
	const {conDB, tableName, contactid, timezone, threadId, deletedby, deletingReason, timeNow} = params;
	const sql = `SELECT ContactAddress, Channel, ConnectedToAgentTimestamp, AgentInteractionDuration, UserName FROM ${tableName} LEFT OUTER JOIN Users ON ${tableName}.UserId = Users.UserId  where ContactId = ?`;
	const result = await rds.getRecordFromRDS(conDB, sql, [contactid]);
	console.log(`${tableName} result: `, result);
	
	if (result.length > 0) {
		await deleteEmailRecord({timezone, result, conDB, threadId, deletedby, deletingReason, timeNow});
	}
}

async function deleteEmailRecord(params) {
	const {timezone, result, conDB, threadId, deletedby, deletingReason, timeNow} = params;
	const ContactTime = await rds.formatTimezone(timezone, result[0].ConnectedToAgentTimestamp);
	const sql_update = 'Update Email_Activity SET TEXT = NULL WHERE  ThreadId = ?';
	await rds.getRecordFromRDS(conDB, sql_update, [threadId]);
	const sql_delete = 'Update Email_Thread SET Deleted = 1 WHERE  ThreadId = ?';
	await rds.getRecordFromRDS(conDB, sql_delete, [threadId]);
	await updateLogs(result, ContactTime, deletedby, deletingReason, timeNow, conDB);
}

async function fetchTranscriptKey(key, contactid, bucketName, s3) {
	const regex = /\/(\d{4})\/(\d{2})\/(\d{2})\//;
	let year;
	let month;
	let day;

	const matches = key.match(regex);
	if (matches && matches.length > 3) {
		year = matches[1];
		month = matches[2];
		day = matches[3];
	}
	const voiceTranscript = `Analysis/Voice/${year}/${month}/${day}/${contactid}_analysis_`;
	const redactedVoiceTranscript = `Analysis/Voice/Redacted/${year}/${month}/${day}/${contactid}_analysis_redacted_`;
	const s3RecordingKey = await getS3ObjectKey(voiceTranscript, bucketName, s3);
	const redactedRecordingKey = await getS3ObjectKey(redactedVoiceTranscript, bucketName, s3);
	return { s3RecordingKey, redactedRecordingKey };
}

function fetchS3Key(recordingKey) {
	const location = recordingKey[0].Location;
	const parts = location.split('/');
	return parts.length > 1 ? parts.slice(1).join('/') : null;
}

async function extractRecordingLink(recordingId, conDB) {
	const sqlQuery = `SELECT Location from Recordings where RecordingId = ?`;
	const field = [recordingId];
	const recordingKey = await rds.getRecordFromRDS(conDB, sqlQuery, field);
	console.log("recordingKey: ", recordingKey);
	return recordingKey;
}

async function deleteRecordingFromS3(BucketName, key, s3) {
	const s3Params = {
		Bucket: BucketName,
		Key: key,
	};
	console.log("DELETE PARAMS", s3Params);
	const command = new DeleteObjectCommand(s3Params);
	const response = await s3.send(command);
	console.log("response: ", response);
}

async function stsImplementation(con, customerId) {
	const sql_query = `SELECT Region, S3BucketName,CrossAccountRole from OmniCustomerDetails where AWSCustomerID = ?`;
	const result = await rds.getRecordFromRDS(con, sql_query, [customerId]);
	console.log({
		result
	});
	let s3;
	if (result[0].CrossAccountRole) {
		const stsParams = {
			RoleArn: result[0].CrossAccountRole,
			DurationSeconds: 1200,
			RoleSessionName: "cross-account-lambda-session" // any string
		};
		const stsCommand = new AssumeRoleCommand(stsParams);
		const stsResp = await stsClient.send(stsCommand);
		console.log({ stsResp });
		s3 = new S3Client({
			region: result[0].Region,
			credentials: {
				accessKeyId: stsResp.Credentials.AccessKeyId,
				secretAccessKey: stsResp.Credentials.SecretAccessKey,
				sessionToken: stsResp.Credentials.SessionToken,
			}
		});
	}
	else {
		s3 = new S3Client({ region: result[0].Region });
	}
	return { result, s3 };
}

async function updateTables(contactid, conDB, deletingReason, deletedby, timezone) {
	const timeNow = await rds.formatTimezone(timezone, new Date());
	const sql = 'SELECT RecordingId, ContactAddress, Channel, ConnectedToAgentTimestamp, AgentInteractionDuration, UserName FROM Call_Detail LEFT OUTER JOIN Users ON Call_Detail.UserId = Users.UserId  where ContactId = ?';
	const result = await rds.getRecordFromRDS(conDB, sql, [contactid]);
	console.log({
		result
	});
	if (result.length > 0) {
		const updateTablePayload1=  {result, contactid, deletedby, deletingReason, timeNow};
		await updateInRelevantTable(conDB, 'Call_Detail', timezone, updateTablePayload1);
	}
	const rcdSelect = 'SELECT RecordingId, ContactAddress, Channel, ConnectedToAgentTimestamp, AgentInteractionDuration, UserName FROM Reporting_Call_Detail LEFT OUTER JOIN Users ON Reporting_Call_Detail.UserId = Users.UserId  where ContactId = ?';
	const rcdResult = await rds.getRecordFromRDS(conDB, rcdSelect, [contactid]);
	console.log({
		rcdResult
	});
	if (rcdResult.length > 0) {
		const updateTablePayload2 = {result: rcdResult, contactid, deletedby, deletingReason, timeNow};
		await updateInRelevantTable(conDB,'Reporting_Call_Detail', timezone, updateTablePayload2);
	}

}
async function updateInRelevantTable(conDB, table, timezone, updateTablePayload) {
	const {result, contactid, deletedby, deletingReason, timeNow} = updateTablePayload;
	const ContactTime = await rds.formatTimezone(timezone, result[0].ConnectedToAgentTimestamp);
	const sql_update = `UPDATE ${table} SET RecordingId = NULL WHERE ContactId = ?`;
	await rds.getRecordFromRDS(conDB, sql_update, [contactid]);
	const sql_delete = 'DELETE FROM Recordings WHERE RecordingId = ?';
	const resultd = await rds.getRecordFromRDS(conDB, sql_delete, [result[0].RecordingId]);
	console.log({
		resultd
	});
	await updateLogs(result, ContactTime, deletedby, deletingReason, timeNow, conDB);
}

async function updateLogs(result, ContactTime, deletedby, deletingReason, timeNow, conDB) {
	const sql_insert = `INSERT INTO Recording_Deletion_Logs (Channel, Duration, ContactDateTime, Agent, Contact, RecordingDeletedBy,
          DeletionReason, DeletionTime)
          VALUES ('${result[0].Channel}', '${result[0].AgentInteractionDuration}', '${ContactTime}',
          '${result[0].UserName}','${result[0].ContactAddress}', '${deletedby}','${deletingReason}','${timeNow}')`;
	console.log({
		sql_insert
	});
	const resulti = await rds.getRecordFromRDS(conDB, sql_insert, []);
	console.log({
		resulti
	});
}

const sendAuditEventToSQS = async (values) => {
	if (values.eventType && values.module) {
		const messageId = `${values.module}_${values.subModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
		const params = {
			MessageBody: JSON.stringify({
				UserId: values.userid,
				DateCreated: values.timeNow,
				Name: values.configName || null,
				ContactId: values.ContactId,
				EventType: values.eventType,
				Module: values.module,
				SubModule: values.subModule,
				Reason: values.reason,
				CreatedBy: values.createdBy
			}),
			QueueUrl: process.env.queueUrl,
			MessageGroupId: `${values.module}_${values.subModule}`,
			MessageDeduplicationId: messageId
		};
		try {
			await sqs.send(new SendMessageCommand(params));
			console.log('Audit log sent to SQS for DeleteCallRecordings');
		} catch (sqsError) {
			console.error('SQS send error:', sqsError);
		}
	}
};

async function getS3ObjectKey(prefix, bucketName, s3) {
	const s3Params = {
		Bucket: bucketName,
		MaxKeys: 5,
		Prefix: prefix
	};
	console.log("LIST PARAMS", s3Params);
	const command = new ListObjectsV2Command(s3Params);
	const response = await s3.send(command);
	console.log("response: ", response);
	if (response.Contents) {
		return response.Contents[0].Key;
	} else {
		return null;
	}

}
