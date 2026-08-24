const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log('EVENT ',event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = JSON.parse(event.body);
  let response = rds.response;
  let conDB;

  const Name = event["Name"];
  const Description = event["Description"];
  const Type = event["Type"];
  const Id = event["Id"];
  const UpdatedBy = event["UpdatedBy"];
  const routingProfileIds = event["routingProfileIds"];
  const EventType = event["EventType"];
  const Module = event["Module"];
  const SubModule = event["SubModule"];
  const Reason = event["Reason"];
  const ConfigName = event["ConfigName"];

  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const timezone = await rds.getTimezone(conDB);
    const updatedDate = await rds.formatTimezone(timezone, new Date());
    
    const queryToUpdateCategory = `UPDATE Template_Category SET Name = ?, Description = ?, Type = ?, UpdatedBy = ?, UpdatedDate = ? WHERE Id = ?`;
    const fieldsToUpdateCategory = [Name, Description, Type, UpdatedBy, updatedDate, Id];

    // begin database transaction
    await conDB.promise().beginTransaction();

    const recordUpdated = await rds.getRecordFromRDS(conDB, queryToUpdateCategory, fieldsToUpdateCategory);
    const affectedRows = recordUpdated.affectedRows;
    if (recordUpdated && affectedRows > 0) {

      const routingProfilesDeleted = await rds.getRecordFromRDS(conDB, 'DELETE FROM RoutingProfileTemplateCategories WHERE CategoryId = ?', [Id]);
      if (routingProfilesDeleted) {
        console.log('Associating Routing Profiles');
        for (const routingProfileId of routingProfileIds) {
          const queryToAssociateRoutingProfiles = 'INSERT INTO RoutingProfileTemplateCategories (CategoryId, RoutingProfileId) values (?,?)';
          await rds.getRecordFromRDS(conDB, queryToAssociateRoutingProfiles, [Id, routingProfileId]);
          console.log('RoutingProfile Associated ', routingProfileId);
        }
      }

      await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: UpdatedBy, EventType, Module, SubModule, Reason: Reason || "Updated Category Template" });

      response.statusCode = 200;
      response.body = JSON.stringify({
        message: "Data has been updated successfully",
      });
    }
    else {
      response.statusCode = 404;
      response.body = JSON.stringify({
        message: "ID Not Found",
      });
    }
    // commit the transaction
    await conDB.promise().commit();
  }
  catch (error) {
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    if (conDB) {
      await rds.endConnection(conDB);
      console.log('DB Connection Ended In Finally');
    }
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
      Reason: data.Reason || "Updated Category Template"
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
