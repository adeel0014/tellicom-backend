const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log("EVENT: ", event);
  let body = JSON.parse(event.body);
  console.log("BODY: ", body);
  let resp = rds.response;
  let username = body.username;

  const UserId = event.headers.userid || event.headers.Userid;

  console.log("USERID:", UserId);
  if (!username) {
    console.log("user not found ", username);
    resp.statusCode = 404;
    resp.body = JSON.stringify({ message: "User not found" });
  }
  else {
    resp = await saveEmailDraftRecord(body, resp, UserId);
  }
  callback(null, resp);
};

async function saveEmailDraftRecord(body, resp, UserId) {
  const fromAdd = body["FromAddress"];
  const toAdd = body["ToAddress"];
  const subject = body["Subject"];
  const cc = body["Cc"];
  const bcc = body["Bcc"];
  const threadId = body["ThreadId"] ? body["ThreadId"] : null;
  const emailBody = body["textBody"];
  const attachmentURL = body["AttachmentURL"];
  const username = body["username"] ? body["username"] : null;
  const isForwarded = body["isForwarded"] ? body["isForwarded"] : false;

  if (!fromAdd && !toAdd && !subject && !cc && !bcc && !emailBody && !attachmentURL) {
    resp.statusCode = 404;
    resp.body = JSON.stringify({ message: "No data inserted" });
  }
  else {
    try {
      const conDB = await rds.createConnectionwithDB(UserId, true);
      const timezone = await rds.getTimezone(conDB);
      const timeNow = await rds.formatTimezone(timezone, new Date());
      const checkQuery = `SELECT COUNT(AgentUserName) FROM Email_Draft WHERE AgentUserName=?`;

      const checkResult = await rds.getRecordFromRDS(conDB, checkQuery, [username]);
      console.log("count: ", checkResult);
      if (checkResult >= 10) {
        resp.statusCode = 406;
        resp.body = JSON.stringify({ message: "Draft limit exceeded" });
        await rds.endConnection(conDB);
      }

      else {
        let query = `INSERT into Email_Draft(FromAddress, ToAddress, Cc, Bcc, Subject, DateTime, Body, ThreadId, AttachmentsURL, AgentUserName, isForwarded) 
                  VALUES(?,?,?,?,?,?,?,?,?,?,?)`;

        const field = [fromAdd, toAdd, cc, bcc, subject, timeNow, emailBody, threadId, attachmentURL, username, isForwarded];

        await rds.getRecordFromRDS(conDB, query, field);
        const getDraftID = `SELECT DraftId From Email_Draft`;
        const check = await rds.getRecordFromRDS(conDB, getDraftID);
        await rds.endConnection(conDB);
        const length = check.length;
        console.log("length: ", length);
        const last = check[length - 1];
        console.log("LAST ID", last);

        resp.statusCode = 200;
        resp.body = JSON.stringify({ message: "Record successfully added", DraftId: last });
      }
    }
    catch (error) {
      console.log({ error });
      resp.statusCode = error.statusCode ? error.statusCode : 500;
      resp.body = JSON.stringify(error);
    }
  }
  return resp;
}