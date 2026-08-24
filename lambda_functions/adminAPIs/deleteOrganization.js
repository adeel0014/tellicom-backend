const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async(event, context, callback) => {
  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  event = event.body;
  

  /////////////////////////////////////////////////////////////////////////////
  let body = event.map((e) => {
    return e.Id;
  });

  const { EventType, Module, SubModule, Reason, ConfigName, CreatedBy } = event[0] || {};

  let Response = {};
  let conDB = await rds.createConnectionwithDB(UserId,true);
  let OrganizationData = `Delete from Organization where Id = ?`;
  let DDIData = `Select * from OrgnizationDDIs where OrgId = ?`;
  try {
    let DDIDataResponse = await rds.getRecordFromRDS(conDB, DDIData, [body]);
    console.log({ DDIDataResponse });
    if(DDIDataResponse.length > 0) {
      Response = {
        status:400,
        body : {
          message: "cannot delete"
        }
      }
      
    } else {
      let deleteOrgData = await rds.getRecordFromRDS(conDB, OrganizationData, [body]);
      console.log({ deleteOrgData });
      if(deleteOrgData.affectedRows > 0){
        await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Organization IDs: ${body.join(', ')}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Organization" });
        Response = {
        status:200,
        body : {
          message: "Successfully Deleted"
        }
      }
      }
    }
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal server error",
        Id: null,
        body: err,
      })
    );
  }
  finally {
    try {
      console.log("Ending Connection Now", conDB.threadId);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
      console.log("THREADiD", conDB.threadId);
    }
    callback(null, Response);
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
      Reason: data.Reason || "Deleted Organization"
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
