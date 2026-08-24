const rds = require("rds");
exports.handler = async (event, context, callback) => {
     try {
     let conDB = await rds.createConnectionwithDB('omningage');
     let query = `SELECT TABLE_NAME as tableName FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'UserAccounts' AND Table_Name like "%_Login_Logout_Event" ;`;
     let result = await rds.getRecordFromRDS(conDB, query);
     console.log("result of query: ", result);
     for (const item of result) {
          let tableName = item.tableName;
          query = `UPDATE ${tableName} SET Logout = 1, StartDateTime = utc_timestamp()
          WHERE StartDateTime <= utc_time() - INTERVAL 5 MINUTE
          AND EventType = 'heartbeat'
          AND Logout = 0`;
          result = await rds.getRecordFromRDS(conDB, query);
          console.log(`affected rows of ${tableName}: `, result.affectedRows);
     }
     await rds.endConnection(conDB);
     return 200;
     }
     catch(exc){
          console.log("error occured: ", exc);
     }


};
