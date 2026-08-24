const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("EVENT ", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = JSON.parse(event.body);
  let response = rds.response;
  let conDB;
  try {
    const Name = event["Name"];
    const Description = event["Description"];
    const Type = event["Type"];
    const CreatedBy = event["CreatedBy"];
    const routingProfileIds = event["routingProfileIds"];
    const EventType = event["EventType"];
    const Module = event["Module"];
    const SubModule = event["SubModule"];
    const Reason = event["Reason"];
    const ConfigName = event["ConfigName"];

    const queryToCreateCategory = `INSERT INTO Template_Category ( Name, Description, Type, CreatedBy, CreatedDate) values (?,?,?,?,?)`;
    const fieldsToCreateCategory = [Name, Description, Type, CreatedBy];
    console.log({ fieldsToCreateCategory });
    const queryToAssociateRoutingProfiles = 'INSERT INTO RoutingProfileTemplateCategories (CategoryId, RoutingProfileId) values (?,?)';

    let categoryId;
    // updating data using database transaction
    try {
      conDB = await rds.createConnectionwithDB(UserId, true);
      const timezone = await rds.getTimezone(conDB);
      const CreatedDate = await rds.formatTimezone(timezone, event["CreatedDate"]);
      fieldsToCreateCategory.push(CreatedDate);
      // begin database transaction
      await conDB.promise().beginTransaction();

      const categoryCreated = await rds.getRecordFromRDS(conDB, queryToCreateCategory, fieldsToCreateCategory);
      console.log({ categoryCreated });
      categoryId = categoryCreated.insertId;
      
      if (routingProfileIds.length > 0) {
        for (const routingProfileId of routingProfileIds) {
          await rds.getRecordFromRDS(conDB, queryToAssociateRoutingProfiles, [categoryId, routingProfileId]);
        } 
      }
      
      // commit the transaction
      await conDB.promise().commit();

      await rds.endConnection(conDB);
      console.log("DB Connection Ended Successfully");
    } catch (error) {
      console.log('ERROR IN TRANSACTION ', error);
      // abort database transaction
      await conDB.promise().rollback();
      console.log('TRANSACTION ROLLBACK');
      throw error;
    }

    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: CreatedBy, EventType, Module, SubModule, Reason: Reason || "Created Category Template" });

    response.statusCode = 200;
    response.body = JSON.stringify({
      Id: categoryId,
      Name: fieldsToCreateCategory[0],
      Description: fieldsToCreateCategory[1],
      Type: fieldsToCreateCategory[2],
      CreatedBy: fieldsToCreateCategory[3],
      CreatedDate: fieldsToCreateCategory[4],
    });
    callback(null, response);
  } catch (error) {
    console.log('ERROR WHILE CREATING CATEGORY ', error);
    response.statusCode = 500;
    response.body = JSON.stringify(error);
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
      Reason: data.Reason || "Created Category Template"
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
