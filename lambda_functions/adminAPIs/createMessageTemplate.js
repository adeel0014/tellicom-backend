const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;

  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)
  let CategoryId = event["CategoryId"];
  let Name = event["Name"];
  let Title = event["Title"];
  let Description = event["Description"];
  let CreatedBy = event["CreatedBy"];
  let TemplateMessage = event["TemplateMessage"];
  let Summary = event['Summary'];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let createDate = await rds.formatTimezone(timezone, new Date())

  let sql = `insert into Template_Messages ( CategoryId, Name, Title, Description, CreatedBy, TemplateMessage, Summary, CreatedDate) values (?,?,?,?,?,?,?,?)`;
  let field = [
    CategoryId,
    Name,
    Title,
    Description,
    CreatedBy,
    TemplateMessage,
    Summary,
    createDate
  ];

  let result = await rds.getRecordFromRDS(conDB, sql, field);
  console.log("RESULYAGYAYAYA", result);
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  }
  catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }

  await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Message Template" });

  let response = {
    Id: result.insertId,
    CategoryId: field[0],
    Name: field[1],
    Title: field[2],
    Description: field[3],
    CreatedBy: field[4],
    TemplateMessage: field[5],
    Summary: field[6],
    CreatedDate: createDate
  };
  callback(null, {
    status: 200,
    message: "Message Template has been created successfully",
    body: response,
  });
};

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
      Reason: data.Reason || "Created Message Template"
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
