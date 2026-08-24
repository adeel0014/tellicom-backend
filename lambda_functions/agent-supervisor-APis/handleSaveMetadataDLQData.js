const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand, GetQueueAttributesCommand } = require("@aws-sdk/client-sqs");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");
const sqsClient = new SQSClient();


exports.handler = async (event, context, callback) => {
  console.log("|||||||event.Records||||||||", event);
  try {
    const count = await getMessageCount();
    const totalCount = parseInt(count.ApproximateNumberOfMessages) + parseInt(count.ApproximateNumberOfMessagesNotVisible) + parseInt(count.ApproximateNumberOfMessagesDelayed);
    console.log("Total Messages: " + totalCount);

    for (let i = 0; i < totalCount; i++) {
      console.log("Fetching Message index: ", i);
      await fetchMsg();
    }
    console.log({ message: "Data has been updated successfully" });
  }
  catch (error) {
    console.log({ error });
  }
  finally {
    console.log("in finally");
  }
};

async function getMessageCount() {
  const params = getParams();
  const command = new GetQueueAttributesCommand(params);
  const sqsData = await sqsClient.send(command);
  return (sqsData.Attributes);
}

function getParams() {
  return {
    QueueUrl: process.env.sqsURL,
    AttributeNames: [
      "ApproximateNumberOfMessages",
      "ApproximateNumberOfMessagesNotVisible",
      "ApproximateNumberOfMessagesDelayed"
    ]
  };
}

async function fetchMsg() {
  const SQSparams = {
    QueueUrl: process.env.sqsURL,
    MaxNumberOfMessages: 1
  };
  const command = new ReceiveMessageCommand(SQSparams);
  const sqsMsg = await sqsClient.send(command);
  console.log({ sqsMsg });
  if (sqsMsg.Messages) {
    console.log(sqsMsg.Messages[0]);
    const receipt = sqsMsg.Messages[0].ReceiptHandle;
    console.log({ receipt });
    const event = JSON.parse(sqsMsg.Messages[0].Body);
    console.log(`event`, event);
    try {
      const userid = event.headers.userid || event.headers.Userid;
      const requestData = await validatePayload(event);
      if (requestData.error) {
        console.log("Validation Error in the body: ", requestData.error);
      }
      else {
        console.log("Validated data: ", requestData);
        const insertedDataResult = await insertionInDatabase(requestData.value, userid);
        if (insertedDataResult) {
          await deleteMessageFromSQS(receipt);

        }

      }
    }

    catch (error) {
      console.log('Error occured while inserting data: ', error);
    }

  }
}
async function validatePayload(event) {
  // payload Validation
  const schema = Joi.object().keys({
    contactId: Joi.string().required(),
    callType: Joi.string(),
    tagIds: Joi.array().items(Joi.number()),
    wrapupIds: Joi.array().items(Joi.number()),
    agentName: Joi.string(),
    contactNote: Joi.string().allow(null, ''),
  }).unknown(false);

  return schema.validate(event.body);
}
async function deleteMessageFromSQS(receipt) {
  const deleteSqsParams = {
    QueueUrl: process.env.sqsURL,
    ReceiptHandle: receipt
  };
  const command = new DeleteMessageCommand(deleteSqsParams);
  const delSqsMsg =  await sqsClient.send(command);
  console.log({ delSqsMsg });
}
async function insertionInDatabase(data, userid) {
  const conDB = await rds.createConnectionwithDB(userid, true);
  try {
    conDB.beginTransaction();

    await insertContactDetails(conDB, data);

    if (data.wrapupIds.length > 0) {
      await insertWrapupCodes(conDB, data);
    }
    if (data.tagIds.length > 0) {
      await insertTags(conDB, data);
    }
    if (data.contactNote && data.contactNote != '') {
      await insertContactNotes(conDB, data);
    }
    conDB.commit();
    let connectionCheck = await checkConnection(conDB);
    if (connectionCheck) {
      console.log("ending connnection in catch");
      await rds.endConnection(conDB);
    }
    return true;
  }
  catch (err) {
    conDB.rollback();
    console.log("error adding data");
    let connectionCheck = await checkConnection(conDB);
    if (connectionCheck) {
      console.log("ending connnection in catch");
      await rds.endConnection(conDB);
    }
    return false;
  }
}
async function checkConnection(conDb) {
  try {
    let checkQuery = `Select 1`;
    await rds.getRecordFromRDS(conDb, checkQuery, []);
    return true;
  }
  catch (e) {
    console.log("error in check connection function", e);
    return false;
  }

}

async function insertWrapupCodes(conDB, data) {
  const wrapupIds = data.wrapupIds.map((wrapupId) => [
    data.contactId,
    wrapupId,
  ]);
  const queryToInsertWrapup = `Insert into Contact_Wrapup (ContactId,WrapupId) Values ?`;
  await rds.getRecordFromRDS(conDB, queryToInsertWrapup, [wrapupIds]);
}

async function insertTags(conDB, data) {
  const contactTagIds = data.tagIds.map((TagId) => [
    data.contactId,
    TagId,
  ]);
  const queryToInsertWrapup = `Insert into Contact_Tag (ContactId,TagId) Values ?`;
  await rds.getRecordFromRDS(conDB, queryToInsertWrapup, [contactTagIds]);
}

async function insertContactNotes(conDB, data) {
  let timezone = await rds.getTimezone(conDB);
  let timeNow = await rds.formatTimezone(timezone, new Date());
  const queryToInsertNotes = `Insert into Contact_Notes (ContactId,Description,CreatedBy,CreatedDate) Values (?,?,?,?)`;
  const fieldforqueryToInsertNotes = [data.contactId, data.contactNote, data.agentName, timeNow];
  await rds.getRecordFromRDS(conDB, queryToInsertNotes, fieldforqueryToInsertNotes);
}

async function insertContactDetails(conDB, data) {
  let fields = [];
  let queryToInsertData;

  if (data.callType && data.callType !== 'simple') {
    queryToInsertData = `INSERT INTO Call_Detail (ContactId, CallType) 
    Values (? , ?)
    ON DUPLICATE KEY UPDATE 
    CallType=?`;
    fields.push(data.contactId);
    fields.push(data.callType);
    fields.push(data.callType);
    await insertInReportingCallDetail(conDB, data);
  }
  else {
    queryToInsertData = "INSERT IGNORE INTO Call_Detail (ContactId) Values (?)";
    fields.push(data.contactId);
  }

  console.log("query: ", queryToInsertData);
  console.log("fields: ", fields);

  await rds.getRecordFromRDS(conDB, queryToInsertData, fields);
}
async function insertInReportingCallDetail(conDB, data) {
  const query = `UPDATE Reporting_Call_Detail 
  SET CallType = ? 
  WHERE ContactId = ?;`;
  const field = [data.callType, data.contactId];
  console.log({ query });
  console.log({ field });
  await rds.getRecordFromRDS(conDB, query, field);

}
