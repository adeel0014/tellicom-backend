const rds = require("rds");

exports.handler = async (event, context, callback) => {
    
    console.log("EVENT",event);
    const userId = event.headers.userid || event.headers.Userid;
    let toNumber = event.toNumber;
    toNumber = toNumber.replace(/ /g,"+");
    console.log({toNumber})
    
    
    let res = [];
    let conDB = await rds.createConnectionwithDB(userId, true);
    let sql = `SELECT * FROM Outbound_Sms_History WHERE toNumber = ?`;

    let result = await rds.getRecordFromRDS(conDB, sql, [toNumber]);
    console.log("Result = ", result);

    try {
        rds.endConnection(conDB);
        console.log("Ending Connection With DB:", conDB.threadId);

    }

    catch (err) {
        console.log("Error in Ending Conection: ", conDB.threadId);
    }
    if (result.length > 0) {
        for (const item of result) {
            res.push({
                fromNumber: item.FromNumber,
                agentId: item.AgentId,
                messageBody: item.MessageBody,
                messageTime: item.MessageTime,
            });
        }
        callback(null, {
            status: 200,
            res
        });
    }
    else {
        callback(null, {
            status: 400,
            message: "No Message Found against this Number",
            body: null,
        });
    }

};
