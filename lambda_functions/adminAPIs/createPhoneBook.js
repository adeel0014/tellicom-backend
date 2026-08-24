const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  const appSource = event.headers['app-source'] || event.headers['App-Source'] || 'admin';
  const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB);
  let timeNow = await rds.formatTimezone(timezone, new Date());

  let { FirstName, LastName, Phone, Description, CreatedBy, EventType, Module, SubModule, Reason, ConfigName } = body;

  // Set is_public based on application source
  let isPublic = (appSource.toLowerCase() === 'admin') ? 1 : 0;

  let sql = `INSERT INTO Phone_Book (FirstName, LastName, Phone, Description, CreatedBy, CreatedDate, is_public) VALUES (?,?,?,?,?,?,?)`;
  let field = [FirstName, LastName, Phone, Description, CreatedBy, timeNow, isPublic];
  let result = await rds.getRecordFromRDS(conDB, sql, field);
  let rds_response = rds.response;

  try {
    console.log("Ending connection now", conDB.threadId);
    await rds.endConnection(conDB);

    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `${FirstName} ${LastName}`, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Phone Book" });

    return response({
      status: 200,
      message: "Phone book has been created successfully",
      body: {
        Id: result.insertId,
        FirstName,
        LastName,
        Phone,
        Description,
        CreatedBy,
        CreatedDate: timeNow,
        is_public: isPublic,
      },
    }, rds_response);
  } catch (err) {
    console.log("ERROR IN END CONNECTION", err);
    return response({ status: 500, message: "Database connection error" }, rds_response);
  }
};

function response(data, res) {
  res.statusCode = data.status;
  res.body = JSON.stringify(data);
  return res;
}

const sendAuditEventToSQS = async (data) => {
  if (data.EventType && data.Module) {
    const auditMessage = {
      UserId: data.userid,
      DateCreated: new Date().toISOString(),
      Name: data.name,
      CreatedBy: data.createdBy,
      EventType: data.EventType,
      Module: data.Module,
      SubModule: data.SubModule,
      Reason: data.Reason || "Created Phone Book"
    };
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${data.Module}_${data.SubModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS for Create");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
