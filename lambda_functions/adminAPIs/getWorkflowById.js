  const rds = require("rds");
  
  exports.handler = async (event, context, callback) => {
    let conDB, response;
    try {
      const UserId = event.headers.userid || event.headers.Userid;
      conDB = await rds.createConnectionwithDB(UserId, true);
      let Id = event.pathParameters.id;
      if (!Id) {
        let error = new Error("Not Found");
        error.status = 404;
        throw error;
      }
      console.log(conDB);
      response = rds.response;
  
      let query = `select * from Workflow where Id = ${Id}`;
      let workflow = await rds.getRecordFromRDS(conDB, query);
      if (workflow.length == 0) {
        let error = new Error("Not Found");
        error.status = 404;
        throw error;
      }
      workflow[0].Actions = [];
      if (workflow[0].Action1) workflow[0].Actions.push(workflow[0].Action1);
      if (workflow[0].Action2) workflow[0].Actions.push(workflow[0].Action2);
      if (workflow[0].Action3) workflow[0].Actions.push(workflow[0].Action3);
      if (workflow[0].Action4) workflow[0].Actions.push(workflow[0].Action4);
      if (workflow[0].Action5) workflow[0].Actions.push(workflow[0].Action5);
  
      delete workflow[0].Action1;
      delete workflow[0].Action2;
      delete workflow[0].Action3;
      delete workflow[0].Action4;
      delete workflow[0].Action5;
  
      query = `select VariableName, Operator, Value from Workflow_Condition where WorkflowId = ${Id}`;
      workflow[0].Conditions = await rds.getRecordFromRDS(conDB, query);
      
        response.statusCode = 200;
       response.body = JSON.stringify(workflow);
      
    } catch (error) {
      console.log(error);
      response.statusCode = error.status || 501
      response.body = JSON.stringify(error);
      
    } finally {
      console.log("RESPONSE", response);
      await rds.endConnection(conDB);
      console.log("Connection Ended Successfully");
      callback(null, response);
    }
  };
