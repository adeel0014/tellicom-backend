const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("SQS audit log event: ", { event });

  let response = rds.response;
  let conDB;
  
  try {
    const records = event.Records || [];
    
    for (const record of records) {
      const messageBody = JSON.parse(record.body);
      console.log("SQS Message Body:", messageBody);
      
      // Get UserId from message body instead of headers
      const UserId = messageBody.UserId || event.headers?.userid;
      
      conDB = await rds.createConnectionwithDB(UserId, true);
      let timezone = await rds.getTimezone(conDB);
      let timeNow = await rds.formatTimezone(timezone, new Date());
      
      const { Name, EventType, Module, SubModule, Reason, CreatedBy } = messageBody;
      
      const query = `INSERT INTO AuditLogs (DateCreated, Name, CreatedBy, EventType, Module, SubModule, Reason) VALUES (?, ?, ?, ?, ?, ?, ?)`;
      
      await rds.getRecordFromRDS(conDB, query, [timeNow, Name, CreatedBy, EventType, Module, SubModule, Reason]);
      
      await rds.endConnection(conDB);
    }
    
    response.statusCode = 200;
    response.body = JSON.stringify({ status: 200, message: "Audit logs processed successfully" });
    callback(null, response);
  }
  catch (error) {
    console.error("ERROR IN CATCH", JSON.stringify(error));
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    callback(null, response);
  }
};
