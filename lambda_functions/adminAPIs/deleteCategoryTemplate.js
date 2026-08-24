const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log(event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = JSON.parse(event.body);
  let response = rds.response;

  const body = event.map(e => {
    return e.Id;
  });

  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = event[0] || {};

  const queryToCheckMessages = `SELECT * from Template_Messages WHERE Template_Messages.CategoryId = ? and isDeleted = 0`;
  const deleteQuery = `UPDATE Template_Category SET IsDeleted=1 WHERE Id=?`;
  const queryToDisassociateRoutingProfiles = 'DELETE FROM RoutingProfileTemplateCategories WHERE CategoryId = ?';

  const conDB = await rds.createConnectionwithDB(UserId, true);
  const templateMessages = await rds.getRecordFromRDS(conDB, queryToCheckMessages, [body]);

  if (templateMessages.length > 0) {
    console.log({templateMessages});
    response.statusCode = 403;
    response.body = JSON.stringify({ message: 'Cannot Delete Because CategoryId Exists In Message Templates' });
    callback(null, response);
    try {
      console.log("Ending SECOND Conntion Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
      console.log("THREADiD", conDB.threadId);
    }
  }
  else {

    try {
      // begin database transaction
      await conDB.promise().beginTransaction();

      const categoryDeleted = await rds.getRecordFromRDS(conDB, deleteQuery, [body]);
      console.log({ categoryDeleted });

      const routingProfilesDisassociated = await rds.getRecordFromRDS(conDB, queryToDisassociateRoutingProfiles, [body]);
      console.log({ routingProfilesDisassociated });

      // commit the transaction
      await conDB.promise().commit();
    } catch (err) {
      console.log('ERROR IN TRANSACTION ', err);
      // abort database transaction
      await conDB.promise().rollback();
      console.log('TRANSACTION ROLLBACK');
    }

    await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Category IDs: ${body.join(', ')}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Category Template" });

    response.statusCode = 200;
    response.body = JSON.stringify({ message: 'Deleted Successfully' });
    callback(null, response);
    try {
      console.log("Ending SECOND Conntion Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
      console.log("THREADiD", conDB.threadId);
    }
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
      Reason: data.Reason || "Deleted Category Template"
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
      console.log("Audit log sent to SQS for Delete");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
