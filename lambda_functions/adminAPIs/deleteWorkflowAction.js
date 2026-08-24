const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");

exports.handler = async (event, context, callback) => {

    console.log("event", event);
    const UserId = event.headers.userid || event.headers.Userid;
    event = JSON.parse(event.body);
    const id = event.Id;
    const EventType = event.EventType;
    const Module = event.Module;
    const SubModule = event.SubModule;
    const Reason = event.Reason;
    const ConfigName = event.ConfigName;
    const CreatedBy = event.CreatedBy;
    let response = rds.response;
    const checkAction = `select * from Workflow where Workflow.Action1 = ${id} or Workflow.Action2 = ${id} or Workflow.Action3 = ${id} or Workflow.Action4 = ${id} or Workflow.Action5 = ${id}`;
    const sql = `DELETE FROM Action WHERE Id = ${id};`;
    let conDB = await rds.createConnectionwithDB(UserId,true);

    
    try {
        let result = await rds.getRecordFromRDS(conDB,checkAction);
        if(result.length > 0){
            response.statusCode = 400;
            response.body = JSON.stringify({
                statusCode : 400,
                message: "Action attached to workflows can not be deleted"
            });
        }else{
            result = await rds.getRecordFromRDS(conDB,sql);
            if(result.affectedRows > 0){
                await sendAuditEventToSQS({ userid: UserId, name: ConfigName || `Action-${id}`, createdBy: CreatedBy || UserId, EventType, Module, SubModule, Reason: Reason || "Deleted Workflow Action" });
                response.statusCode = 200;
                response.body = JSON.stringify({
                    statusCode: 200,
                    Id: id,
                    message: "Action has been deleted"
                });
            }else{
                response.statusCode = 404;
                response.body = JSON.stringify({
                    statusCode : 404,
                    message: "Not Found"
                });
            }
        }
    } catch (err) {
        response.statusCode = 500;
        response.body = JSON.stringify({
            statusCode : 500,
            message: "Internal Server Error"
        });
        console.log("error",err);
    } finally{
        console.log("Ending connection");
        await rds.endConnection(conDB);
        console.log("Connection ended");
        callback(null,response);
    }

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
      Reason: data.Reason || "Deleted Workflow Action"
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
