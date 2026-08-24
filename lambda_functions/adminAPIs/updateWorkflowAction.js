const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log('event', event);
    const channelsAllowed = ['All', 'Voice', 'Chat', 'Email'];
    const UserId = event.headers.userid || event.headers.Userid;

    const eventData = JSON.parse(event.body);
    const schema = Joi.object().keys({
        Id: Joi.number().required(),
        Name: Joi.string().required(),
        Title: Joi.string().required(),
        Description: Joi.string().allow(null, ''),
        URL: Joi.string().required(),
        Type: Joi.string().required(),
        UpdatedBy: Joi.string().required(),
        Channels: Joi.string().required().valid(...channelsAllowed),
    }).unknown(true);

    const values = schema.validate({ ...eventData });
    if (values.error) {
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
    }
    // getting all the event variables
    const Id = eventData.Id;
    const Name = eventData.Name;
    const Title = eventData.Title;
    const Description = eventData.Description;
    const BrowseUrl = eventData.URL;
    const Type = eventData.Type;
    const UpdatedBy = eventData.UpdatedBy;
    const Channels = eventData.Channels;
    const EventType = eventData.EventType;
    const Module = eventData.Module;
    const SubModule = eventData.SubModule;
    const Reason = eventData.Reason;
    const ConfigName = eventData.ConfigName;
    let conDB;

    let response = rds.response;
    // establishing a database connection
    // Update process starts
    try {

        // check if any of the data is not null
        conDB = await rds.createConnectionwithDB(UserId, true);
        let timezone = await rds.getTimezone(conDB)
        let timeNow = await rds.formatTimezone(timezone, new Date());
        const validationQuery = `SELECT COUNT(Id) AS count FROM Action WHERE Id != ? AND (Name = ? OR Title = ?)`;
        const validationResult = await rds.getRecordFromRDS(conDB, validationQuery, [Id, Name, Title]);
        if (validationResult[0].count) {
            response.statusCode = 403;
            response.body = JSON.stringify({
                statusCode: 403,
                message: "DUP_ENTRY"
            })
            await rds.endConnection(conDB);
            return callback(null, response);
        }

        let sql = `UPDATE Action SET Name=?, Title=?, Description=?, BrowseUrl=?, Type=?, UpdatedBy = ?, UpdatedDate = ?, Channel = ? WHERE Id=?`;
        let field = [Name, Title, Description, BrowseUrl, Type, UpdatedBy, timeNow, Channels, Id];
        let update = await rds.getRecordFromRDS(conDB, sql, field);
        await rds.endConnection(conDB);
        if (update.affectedRows > 0) { // if workflow was found and updated
            console.log("workflow action updated successfully");
            await sendAuditEventToSQS({ userid: UserId, name: ConfigName || Name, createdBy: UpdatedBy, EventType, Module, SubModule, Reason: Reason || "Updated Workflow Action" });
            response.statusCode = 200;
            response.body = JSON.stringify({
                statusCode: 200,
                Id: Id,
                Name: Name,
                Title: Title,
                Description: Description,
                URL: BrowseUrl,
                Type: Type,
                UpdatedBy: UpdatedBy
            });
        }
        else { // if workflow was not found
            response.statusCode = 404;
            response.body = JSON.stringify({
                statusCode: 404,
                message: "Not Found"
            });
        }

    }
    catch (err) { // any internal error
        let message = "Internal server error";
        let statusCode = 500;
        if (err?.code === 'ER_DUP_ENTRY') {
            message = "DUP_ENTRY";
            statusCode = 403;
        }
        response.statusCode = statusCode;
        response.body = JSON.stringify({
            statusCode,
            message
        });

        console.error("error", err);
        await rds.endConnection(conDB);
    }
    finally {
        console.log("Ending co  nnection");
        console.log("Connection ended successfully");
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
      Reason: data.Reason || "Updated Workflow Action"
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
