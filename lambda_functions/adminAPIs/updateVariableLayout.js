const rds = require("rds");
exports.handler = async (event, context, callback) => {
  console.log(event.body);
  const UserId = event.headers.userid || event.headers.Userid;
  let displayName = event.body['displayName'];
  event = event.body.data;
  console.log({ displayName })
  /////////////////////////////////////////////////////////////////////////////

  let conDB = await rds.createConnectionwithDB(UserId, true);

  for (const customVariable of event) {

    console.log({ customVariable })
    let updateQuerry = `UPDATE Variable_Layout SET VariableName=?, Label=?,  IsDeleted=?, UpdatedBy=?, DisplayName=?,SubstitutableCustomVariable=?, UpdatedDate= now() WHERE Id=?`;
    let UpdateDisplayName3 = await rds.getRecordFromRDS(conDB, updateQuerry, [customVariable.VariableName, customVariable.Label, customVariable.isDeleted, customVariable.updatedBy, displayName,customVariable.substitutableCustomVariable,customVariable.id])

    console.log({ UpdateDisplayName3 });
  }
  try {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
  }
  catch (err) {
    console.log("ERROR IN END CONNECTON", err);
    console.log("THREADiD", conDB.threadId);
  }
  callback(null, {
    status: 200,
    message: "successfully updated",
    body: null,
  });
};
