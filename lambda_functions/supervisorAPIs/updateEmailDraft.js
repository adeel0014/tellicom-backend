const rds = require("rds");
exports.handler = async (event, context, callback) => {
  let resp = rds.response;

  const UserId = event.headers.userid || event.headers.Userid;
  let body = JSON.parse(event.body);
  console.log("BODY: ", body);

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB);
  let timeNow = await rds.formatTimezone(timezone, new Date());
  let emailDraftQuery = `SELECT DraftId FROM Email_Draft`;
  let emailDraftQueryResult = await rds.getRecordFromRDS(conDB, emailDraftQuery);

  await rds.endConnection(conDB);
  console.log("query result: ", emailDraftQueryResult);

  const draftId = body["draftId"];

  const checkEmailDraftId = emailDraftQueryResult.filter(item => item.DraftId == draftId);
  if (checkEmailDraftId.length > 0) {
    resp = await updateEmailDraftRecord(body, resp, UserId, draftId, timeNow);
  }
  else {
    resp.statusCode = 404;
    resp.body = JSON.stringify({ message: "Draft ID not found" });
    callback(null, resp);
  }
  callback(null, resp);
};

async function updateEmailDraftRecord(body, resp, UserId, draftId, timeNow) {
  const fromAdd = body["FromAddress"] ? body["FromAddress"] : null;
  const toAdd = body["ToAddress"] ? body["ToAddress"] : null;
  const cc = body["Cc"] ? body["Cc"] : null;
  const bcc = body["Bcc"] ? body["Bcc"] : null;
  const subject = body["Subject"] ? body["Subject"] : null;
  const emailBody = body["textBody"] ? body["textBody"] : null;
  const attachmentURL = body["AttachmentURL"] ? body["AttachmentURL"] : null;
  const isForwarded = body["isForwarded"] ? body["isForwarded"] : false;

  try {
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const query = `UPDATE Email_Draft SET FromAddress=?, ToAddress=?, Cc=?, Bcc=?, Subject=?, DateTime=?, Body=?, AttachmentsURL=?, isForwarded=? WHERE DraftId=?`;
    const field = [fromAdd, toAdd, cc, bcc, subject, timeNow, emailBody, attachmentURL, isForwarded, draftId];
    const result = await rds.getRecordFromRDS(conDB, query, field);
    await rds.endConnection(conDB);

    if (result && result.affectedRows > 0) {
      resp.statusCode = 200;
      resp.body = JSON.stringify({ message: "Draft updated successfully" });
    }
  }
  catch (error) {
    console.log({ error });
    resp.statusCode = error.statusCode ? error.statusCode : 500;
    resp.body = JSON.stringify(error);
  }
  return resp;
}