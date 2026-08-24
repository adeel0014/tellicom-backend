const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const maxWorkflowCount = 100;

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event.body = JSON.parse(event.body);
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)
  let timeNow = await rds.formatTimezone(timezone, new Date().toISOString().slice(0, 19).replace("T", " "));
  let response = rds.response;
  try {
    let query = `select * from Workflow`;
    let result = await rds.getRecordFromRDS(conDB, query);
    if (result.length >= maxWorkflowCount) {
      let error = new Error("Your workflow creation quota is finished");
      error.status = 400;
      throw error;
    }
    if (event.body.Actions.length > 5) {
      let error = new Error("More than five actions are not allowed.");
      error.status = 400;
      throw error;
    }
    if (event.body.Conditions.length > 5) {
      let error = new Error("More than five conditions are not allowed.");
      error.status = 400;
      throw error;
    }
    query = `select * from Workflow where Name = ?`;
    result = await rds.getRecordFromRDS(conDB, query, [event.body.Name]);
    console.log(result.length);
    if (result.length > 0) {
      let error = new Error("Name is duplicate");
      error.status = 409;
      throw error;
    }
    query = `insert into Workflow 
                (
                  Name,
                  Description, 
                  ActionEvent, 
                  Action1, 
                  Action2, 
                  Action3, 
                  Action4, 
                  Action5, 
                  CreatedBy, 
                  CreatedDate,
                  Type
                )
                  values (?,?,?,?,?,?,?,?,?,?,?
                    )`;

    let fields = [
      event.body.Name,
      event.body.Description,
      event.body.ActionEvent,
      event.body.Actions[0],
      event.body.Actions[1],
      event.body.Actions[2],
      event.body.Actions[3],
      event.body.Actions[4],
      event.body.CreatedBy,
      timeNow,
      event.body.Type
    ];
    result = await rds.getRecordFromRDS(conDB, query, fields);
    console.log(result);
    query = `select * from Workflow where Name = ?`;
    result = await rds.getRecordFromRDS(conDB, query, [event.body.Name]);
    event.body.Id = result[0].Id;
    query = `insert into Workflow_Condition (VariableName,Operator,Value,WorkflowId,CreatedBy,CreatedDate) values (?,?,?,?,?,?)`;
    for (const condition of event.body.Conditions) {
      fields = [
        condition.VariableName,
        condition.Operator,
        condition.Value,
        result[0].Id,
        event.body.CreatedBy,
        timeNow,
      ];
      await rds.getRecordFromRDS(conDB, query, fields);
    }

    await sendAuditEventToSQS({ userid: UserId, name: event.body.ConfigName || event.body.Name, createdBy: event.body.CreatedBy, EventType: event.body.EventType, Module: event.body.Module, SubModule: event.body.SubModule, Reason: event.body.Reason || "Created Workflow" });

    response.statusCode = 200;
    response.body = JSON.stringify(event.body);

  }
  catch (error) {
    console.log(error)
    response.body = JSON.stringify(error);
    response.statusCode = error.status || 501;
  }
  finally {
    console.log("RESPONSE", response);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, response);
  }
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
      Reason: data.Reason || "Created Workflow"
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
