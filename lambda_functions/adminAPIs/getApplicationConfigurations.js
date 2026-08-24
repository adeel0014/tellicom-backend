const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;

  if (!UserId) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", "Invalid payload or header provided.");
  }

  let conDB;
  let res = rds.response;
  let appConfigQuery = `SELECT * from Admin_Configurations_V2`;

  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const configs = await rds.getRecordFromRDS(conDB, appConfigQuery);
    await rds.endConnection(conDB);

    const appConfiguration = configs.reduce((acc, cur) => {
      acc.push({
        configName: cur.configName, value: cur.value ?? "", id: cur.id, role: cur.role
      })
      return acc
    }, []);

    const arr = [
      ...appConfiguration,
    ];

    res.statusCode = 200;
    res.body = JSON.stringify({ message: "Success", data: arr, status: 200 });
    callback(null, res);
  }
  catch (err) {
    console.log("Error in getting configurations", {err, userId: event.headers?.userid || null});
    res.statusCode = 500;
    res.body = JSON.stringify({ message: "internal server error", status: 500 });
    callback(null, res);
  }
};

