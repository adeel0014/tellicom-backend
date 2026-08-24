const rds = require("rds");

exports.handler = async (event, context, callback) => {
  let conDB, response;
  try {
    const UserId = event.headers.userid || event.headers.Userid;
    conDB = await rds.createConnectionwithDB(UserId, true);
    response = rds.response;
    let query = `select * from Workflow Order by CreatedDate Desc`;
    let result = await rds.getRecordFromRDS(conDB, query);
    for (let i = 0; i < result.length; i++) {
      result[i].Actions = [];
      if (result[i].Action1) result[i].Actions.push(result[i].Action1);
      if (result[i].Action2) result[i].Actions.push(result[i].Action2);
      if (result[i].Action3) result[i].Actions.push(result[i].Action3);
      if (result[i].Action4) result[i].Actions.push(result[i].Action4);
      if (result[i].Action5) result[i].Actions.push(result[i].Action5);

      delete result[i].Action1;
      delete result[i].Action2;
      delete result[i].Action3;
      delete result[i].Action4;
      delete result[i].Action5;
    }
    response.statusCode = 200;
    response.body = JSON.stringify(result);
    
  } catch (error) {
    console.log("Error in getting workflows",{error, userId: event.headers?.userid || null});
    response.statusCode = error.status || 501;
    response.body = JSON.stringify(error);
  } finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
