const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);
  event.body = JSON.parse(event.body);
  const UserId = event.headers.userid || event.headers.Userid;
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB)
  let timeNow = await rds.formatTimezone(timezone, new Date().toISOString().slice(0, 19).replace("T", " "));
  let response = rds.response;
  try {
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
    let query = `select * from Workflow where Id = '${event.body.Id}'`;
    let result = await rds.getRecordFromRDS(conDB, query);
    console.log(result.length);
    if (result.length == 0) {
      let error = new Error("Not Found");
      error.status = 404;
      throw error;
    }
    query = `select * from Workflow where Name = '${event.body.Name}' and Id <>  '${event.body.Id}'`;
    result = await rds.getRecordFromRDS(conDB, query);
    if (result.length > 0) {
      let error = new Error("Name is duplicate");
      error.status = 409;
      throw error;
    }
    query = `update Workflow set Name=?,
                  Description=?,
                  ActionEvent=?,
                  Action1=?,
                  Action2=?,
                  Action3=?,
                  Action4=?,
                  Action5=?,
                  UpdatedBy=?,
                  UpdatedDate=?,
                  Type=?
                  where Id=?
                  `;
    let fields = [
      event.body.Name,
      event.body.Description,
      event.body.ActionEvent,
      event.body.Actions[0],
      event.body.Actions[1],
      event.body.Actions[2],
      event.body.Actions[3],
      event.body.Actions[4],
      event.body.UpdatedBy,
      timeNow,
      event.body.Type,
      event.body.Id,
    ];
    await rds.getRecordFromRDS(conDB, query, fields);
    query = `delete from Workflow_Condition where WorkflowId = ${event.body.Id}`;
    await rds.getRecordFromRDS(conDB, query);
    query = `insert into Workflow_Condition (VariableName,Operator,Value,WorkflowId,CreatedBy,CreatedDate) values (?,?,?,?,?,?)`;
    for (let i = 0; i < event.body.Conditions.length; i++) {
      fields = [
        event.body.Conditions[i].VariableName,
        event.body.Conditions[i].Operator,
        event.body.Conditions[i].Value,
        event.body.Id,
        event.body.UpdatedBy,
        timeNow,
      ];
      await rds.getRecordFromRDS(conDB, query, fields);
    }

    await sendAuditEventToSQS({ userid: UserId, name: event.body.ConfigName || event.body.Name, createdBy: event.body.UpdatedBy, EventType: event.body.EventType, Module: event.body.Module, SubModule: event.body.SubModule, Reason: event.body.Reason || "Updated Workflow" });

    response.body = JSON.stringify(event.body);
    response.statusCode = 200
  }
  catch (error) {
    console.log(error);
    response.statusCode = error.status || 501;
    response.body = JSON.stringify(error);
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
      Reason: data.Reason || "Updated Workflow"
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
      console.log("Audit log sent to SQS for Update");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
