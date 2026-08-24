const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);

  let body = JSON.parse(event.body);

  /////////////////////////////////////////////////////////////////////////////

  let ContactId = body["ContactId"];
  let CallingNumber = body["CallingNumber"];
  CallingNumber = CallingNumber != null ? CallingNumber : null;

  let CalledNumber = body["CalledNumber"];
  CalledNumber = CalledNumber != null ? CalledNumber : null;

  let NodeName = body["NodeName"];
  NodeName = NodeName != null ? NodeName : null;

  let Type = body["Type"];
  
  let DateTime1 = new Date().setMilliseconds(0);
  DateTime1 = new Date(DateTime1).toISOString()
  console.log({ DateTime1 });
  
  let dateTime = body["DateTime"] ? body["DateTime"] : DateTime1;
  let response = rds.response;
  let fields = [ContactId, CallingNumber, CalledNumber];
  let Nodes = [];
  const UserId = event.headers.userid || event.headers.Userid;
  let sql = ` SELECT  CallingNumber,CalledNumber,NodeName, DateTime, Type FROM  IVR_Journey WHERE ContactId=?`;
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let timezone = await rds.getTimezone(conDB);
  dateTime = await rds.formatTimezone(timezone, dateTime);  
  try {

    let Result = await rds.getRecordFromRDS(conDB, sql, [ContactId]);
    console.log("Result",Result);
    Result = Result.sort((a, b) => new Date(a.DateTime) - new Date(b.DateTime))
    let lastNodeType;
    if (Result.length > 0) {

      for (const item of Result) {
        console.log(item);
        Nodes.push({
          NodeName: item.NodeName,
          DateTime: item.DateTime,
          Type: item.Type,
        });
        lastNodeType = item.Type;
      }
    }
    
    if (Type != "SYSTEM" && Type != lastNodeType) {
      fields.push(NodeName, dateTime, Type);
      await addNode(conDB, fields);
      Nodes.push({
        NodeName: NodeName,
        DateTime: dateTime,
        Type: Type,
      });
    }
    response.statusCode = 200;
    response.body = JSON.stringify(Nodes);
  }
  catch (error) {
    console.log({ error });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
  finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
async function addNode(conDB, fields) {
  let query = `INSERT into  IVR_Journey(ContactId, CallingNumber, CalledNumber, NodeName, DateTime,Type)  Values(?,?,?,?,?,?)`;
  await rds.getRecordFromRDS(conDB, query, fields);

}