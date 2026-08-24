const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  const channelsAllowed = ['All', 'Voice', 'Chat', 'Email'];
  event = JSON.parse(event.body);
  // payload Validation
  const schema = Joi.object().keys({
    Name: Joi.string().required(),
    Title: Joi.string().required(),
    Description: Joi.string().allow(null, ''),
    URL: Joi.string().required(),
    Type: Joi.string().required(),
    CreatedBy: Joi.string().required(),
    Channels: Joi.string().required().valid(...channelsAllowed),
  }).unknown(true);

  const values = schema.validate({ ...event });
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }
  /////////////////////////////////////////////////////////////////////////////
  let Name = event["Name"];
  let Title = event["Title"];
  let Description = event["Description"];
  let BrowseURL = event['URL'];
  let Type = event['Type'];
  let CreatedBy = event["CreatedBy"];
  let Channels = event["Channels"];
  let EventType = event["EventType"];
  let Module = event["Module"];
  let SubModule = event["SubModule"];
  let Reason = event["Reason"];
  let ConfigName = event["ConfigName"];
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let response = rds.response;
  let CreateAction = `INSERT into  Action(Name,Title,Description,BrowseURL,Type,CreatedBy,Channel,CreatedDate) Values(?,?,?,?,?,?,?,now());`;
  let field = [Name, Title, Description, BrowseURL, Type, CreatedBy, Channels];
  console.log('field', field);
  let check = `SELECT * from Action where Name = '${Name}' or Title = '${Title}'`;
  try {
    let result = await rds.getRecordFromRDS(conDB, check);
    if (result.length == 0) {
      let create = await rds.getRecordFromRDS(conDB, CreateAction, field);
      console.log({ create });
      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Workflow Action" });
      response.statusCode = 200;
      response.body = JSON.stringify({
        statusCode: 200,
        ActionId: create.insertId,
        message: "Action has been created Successfully"
      });
    }
    else {
      response.body = JSON.stringify({
        statusCode: 403,
        message: "Can not add multiple actions of same name or title"
      });
    }

  }
  catch (err) {
    response.statusCode = 501
    context.fail(
      JSON.stringify({
        statusCode: 501,
        message: "Internal server error",
        Id: null,
        body: err,
      })
    );
  }
  finally {
    console.log("Ending Connection Now", conDB.threadId);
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
      Reason: data.Reason || "Created Workflow Action"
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
