const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log("Received event: " + event);
    const customerID = event['customerID'];
    let con = await rds.createConnectionwithDB('omningage',false);
    
    let sql = `SELECT OmniCustomerID FROM OmniCustomerDetails where AWSCustomerID =  ?`;
    let resultt = await rds.getRecordFromRDS(con, sql, [customerID]);
    console.log("RESULT", resultt);
    try {
      console.log("Ending SECOND Conntion Now", con.threadId);
      await rds.endConnection(con);
      console.log("Connection Ended Successfully");
    }
    catch (err) {
      console.log("ERROR IN END CONNECTON", err);
      console.log("THREADiD", con.threadId);
    }
   if (resultt.length > 0) {
       callback(null , {
           "status": 200,
           "Message": "Customer ID Exists",
           "CustoemrID": resultt.OmniCustomerID
       });
   } else {
       callback(null , {
           "status": 404,
           "Message": "Customer ID Not Found",
           "CustoemrID": customerID
       });
   }
};
