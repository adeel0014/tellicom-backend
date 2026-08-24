const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  const UserId = event.headers.userid || event.headers.Userid;
  const UserName = event.queryStringParameters.username;
  let conDB;
  let response = rds.response;

  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    const callRecords = await fetchAgentCallRecords(conDB, UserName);

    if (callRecords.length === 0) {
      await rds.endConnection(conDB);
      return sendResponse(callback, response, 404, { message: "No data found" });
    }

    const contacts = transformCallRecords(callRecords);
    sendResponse(callback, response, 200, contacts);
  } catch (error) {
    console.log("Error while getting agent call recording:", { error, UserId, UserName });
    if (conDB) {
      await rds.endConnection(conDB);
    }
    response.statusCode = error.statusCode || 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  }
};

async function fetchAgentCallRecords(conDB, userName) {
  const sql = `SELECT distinct d.ContactId, d.ContactAddress, ConnectedToAgentTimestamp,
              d.InitiationMethod, InitiationTimestamp,  d.AgentInteractionDuration,
              d.WrapUpData, d.Tag, d.Channel, cn.Description,d.CustomerHoldDuration,d.ACW, p.FirstName, p.LastName
              FROM Call_Detail d
			  LEFT OUTER JOIN Contact_Notes cn ON d.ContactId = cn.ContactId
              LEFT OUTER JOIN Users u ON d.UserId = u.UserId
              LEFT OUTER JOIN Customer_Detail p ON d.ContactAddress = p.PrimaryPhone || d.ContactAddress = p.SecondaryPhone
              WHERE u.UserName = ? AND d.Channel = 'VOICE' AND d.InitiationMethod = 'OUTBOUND' AND ConnectedToAgentTimestamp IS NOT null ORDER BY d.InitiationTimestamp DESC limit 10`;
  return await rds.getRecordFromRDS(conDB, sql, [userName]);
}

function transformCallRecords(records) {
  return records.map(item => ({
    DateTime: item.ConnectedToAgentTimestamp,
    Name: formatCustomerName(item.FirstName, item.LastName),
    Phone: item.ContactAddress,
    Duration: item.AgentInteractionDuration + item.CustomerHoldDuration + item.ACW,
    CallType: item.InitiationMethod,
    ContactNotes: item.ContactNotes
  }));
}

function formatCustomerName(firstName = "", lastName = "") {
  const fullName = firstName + " " + lastName;
  return fullName.trim() === "" ? "Unknown" : fullName;
}

function sendResponse(callback, response, statusCode, body) {
  response.statusCode = statusCode;
  response.body = JSON.stringify(body);
  callback(null, response);
}
