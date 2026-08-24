const { ConnectCasesClient, GetCaseAuditEventsCommand } = require("@aws-sdk/client-connectcases");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");
exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  const schema = Joi.object().keys({
    caseId: Joi.string().required(),
    nextToken: Joi.string().allow('')
  });
  const data = JSON.parse(event.body);
  const values = schema.validate({ ...data });
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }
  const response = rds.response;
  const responseBody = {};
  try {
    const client = await getConnectCasesClient(UserId);
    const domainId = await getCasesDomainId(UserId);
    if (domainId) {
      const params = {
        domainId: domainId,
        caseId: data.caseId,
        maxResults: 5,
        nextToken: data.nextToken
      };
      const caseAuditResponse = await getCaseAuditEvents(client, params, 3);
      if (caseAuditResponse.auditEvents) {
        responseBody.auditEvents = await getAgentNames(caseAuditResponse.auditEvents, UserId);
        if (caseAuditResponse.nextToken) {
          responseBody.nextToken = caseAuditResponse.nextToken;
        }
        response.statusCode = 200;
        response.body = JSON.stringify(responseBody);
      }
    } else {
      response.statusCode = 404;
      response.body = JSON.stringify({ message: 'Case Domain ARN not found!' });
    }
    callback(null, response);
  } catch (error) {
    console.log("Error getting Case Audit Events:", { error, UserId, event: event.body });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({ message: "Internal Server Error" });
    callback(null, response);
  }
};

async function getConnectCasesClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      client = new ConnectCasesClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new ConnectCasesClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting Connect Cases Client", { error, userId });
  }
}

async function getCaseAuditEvents(client, params, maxRetries) {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      const command = new GetCaseAuditEventsCommand(params);
      const response = await client.send(command);
      return response;
    } catch (error) {
      if (error.name === "TooManyRequestsException" && attempt < maxRetries - 1) {
        const delay = Math.pow(2, attempt) * 1000;
        console.log(`Retrying due to TooManyRequestsException (Attempt ${attempt + 1})...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        attempt++;
      } else {
        throw error;
      }
    }
  }
}

async function getCasesDomainId(UserId) {
  try {
    const query = `SELECT * FROM Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const resultDB = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);
    if (resultDB.length > 0 && resultDB[0].value) {
      const parts = resultDB[0].value.split('domain/');
      const domainId = parts[parts.length - 1];
      return domainId;
    } else {
      return null;
    }
  } catch (error) {
    console.log("Error getting Cases Domain Id:", { error, UserId });
    throw new Error("Failed to retrieve Cases Domain ARN");
  }
}


async function getAgentNames(items, UserId) {
  try {
    let userIds = [...new Set(items.map(item => item.performedBy?.user?.userArn?.split('agent/').pop()))];
    userIds = userIds.filter(id => id);
    let assignedUserIds = getAssignedUserIds(items);
    if (userIds.length > 0 || assignedUserIds.length > 0) {
      let ids = [...new Set([...userIds, ...assignedUserIds])];
      const sql = `SELECT UserId, FirstName, LastName FROM Users WHERE UserId IN (?)`;
      const conDB = await rds.createConnectionwithDB(UserId, true);
      const resultDB = await rds.getRecordFromRDS(conDB, sql, [ids]);
      await rds.endConnection(conDB);

      if (resultDB.length > 0) {
        const userMap = resultDB.reduce((map, user) => {
          map[user.UserId] = `${user.FirstName} ${user.LastName}`;
          return map;
        }, {});
        if (userIds.length > 0) {
          items = items.map(item => {
            const userId = item.performedBy?.user?.userArn?.split('agent/').pop();
            if (userId && userMap[userId]) {
              item.performedBy.userName = userMap[userId];
            }
            return item;
          });
        }
        if (assignedUserIds.length > 0) {
          items.forEach(item => {
            const assignedUserField = item.fields.find(field => field.eventFieldId === "assigned_user");
            const newUserId = assignedUserField?.newValue?.stringValue.split('agent/').pop();
            if (newUserId && userMap[newUserId]) {
              item.fields.forEach(field => {
                if (field.eventFieldId === "assigned_user") {
                  field.newValue.assignedUserName = userMap[newUserId];
                }
              });
            }
            const oldUserId = assignedUserField?.oldValue?.stringValue.split('agent/').pop();
            if (oldUserId && userMap[oldUserId]) {
              item.fields.forEach(field => {
                if (field.eventFieldId === "assigned_user") {
                  field.oldValue.assignedUserName = userMap[oldUserId];
                }
              });
            }
          });
        }
      }
      return items;
    }
    return items;
  } catch (error) {
    console.log("Error while getting Agent Names:", { error, items, UserId });
    throw error;
  }
}

function getAssignedUserIds(items) {
  const assignedUserIds = [];
  items.forEach(item => {
    const assignedUserField = item.fields.find(field => field.eventFieldId === "assigned_user");
    if (assignedUserField?.newValue?.stringValue) {
      const newUserId = assignedUserField?.newValue?.stringValue ? assignedUserField.newValue.stringValue.split('agent/').pop() : null;
      assignedUserIds.push(newUserId);
      const oldUserId = assignedUserField?.oldValue?.stringValue ? assignedUserField.oldValue.stringValue.split('agent/').pop() : null;
      assignedUserIds.push(oldUserId);
    }
  });
  return assignedUserIds.filter(id => id);
}