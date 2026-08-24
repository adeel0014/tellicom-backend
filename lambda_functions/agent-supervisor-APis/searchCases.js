const { ConnectCasesClient, SearchCasesCommand } = require("@aws-sdk/client-connectcases");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  const userId = event.headers.userid || event.headers.Userid;
  const eventBody = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
  const validationError = validateInput(eventBody);
  if (validationError) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", validationError);
  }
  const response = rds.response;

  try {
    const searchResult = await executeSearchCases(userId, eventBody);
    Object.assign(response, searchResult);
    callback(null, response);
  } catch (error) {
    console.log("Error while processing search cases:", error, eventBody);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({ error: error.message || "Internal Server Error" });
    callback(null, response);
  }

};

function validateInput(eventBody) {
  const schema = getSchemaObject();
  const values = schema.validate({ ...eventBody });
  return values.error ? values.error.details : null;
}

async function executeSearchCases(userId, data) {
  try {
    const [client, customerDetails] = await Promise.all([
      getConnectCasesClient(userId),
      getCustomerDetails(userId)
    ]);

    if (customerDetails.length === 0) {
      return { statusCode: 404, body: JSON.stringify({ message: 'Customer details not found!' }) };
    }

    const configs = await fetchDomainConfigurations(userId);
    if (configs.length === 0) {
      return { statusCode: 404, body: JSON.stringify({ message: 'Customer Profile Domain Name and Cases ARN not found!' }) };
    }

    const domainName = configs[0].value;
    const domainId = extractDomainId(configs[1].value);
    const params = buildSearchParams(data, domainId, domainName, customerDetails[0]);

    console.log("Params", params);
    const casesResp = await client.send(new SearchCasesCommand(params));
    console.log("Cases:", casesResp);

    return formatCasesResponse(casesResp, userId);
  } catch (error) {
    console.log("Error while searching cases:", { error, userId, data });
    throw error;
  }
}

async function fetchDomainConfigurations(userId) {
  const conDB = await rds.createConnectionwithDB(userId, true);
  const query = `SELECT * 
  FROM Admin_Configurations_V2 
  WHERE configName IN (?, ?)
  ORDER BY 
    CASE 
      WHEN configName = 'CustomerProfileDomainName' THEN 1 
      WHEN configName = 'CasesDomainARN' THEN 2 
    END
  `;
  const fields = ["CustomerProfileDomainName", "CasesDomainARN"];
  const result = await rds.getRecordFromRDS(conDB, query, fields);
  console.log({ result });
  await rds.endConnection(conDB);
  return result;
}

function buildSearchParams(data, domainId, domainName, customerDetails) {
  const params = {
    domainId,
    maxResults: 50,
    nextToken: data.nextToken,
    searchTerm: data.searchTerm,
    fields: [
      { id: "status" },
      { id: "title" },
      { id: "reference_number" },
      { id: "created_datetime" },
      { id: "assigned_user" }
    ],
    sorts: [
      {
        fieldId: "last_updated_datetime",
        sortOrder: "Desc",
      }
    ],
  };

  if (data.filter !== "") {
    params.filter = convertIdsToArn(data.filter, domainName, customerDetails);
  }

  return params;
}

function convertIdsToArn(filterObj, domainName, customerDetails) {
  filterObj.andAll.forEach((andItem) => {
    if (andItem.orAll) {
      andItem.orAll.forEach((orItem) => {
        if (orItem?.field?.equalTo?.id === "assigned_user") {
          const agentId = orItem.field.equalTo.value.stringValue;
          const agentArn = `arn:aws:connect:${customerDetails.Region}:${customerDetails.AWSAccountNo}:instance/${customerDetails.AWSConnectNo}/agent/${agentId}`
          orItem.field.equalTo.value.stringValue = agentArn;
          console.log("Updated agent ARN:", agentArn);
        } else if (orItem?.field?.equalTo?.id === "customer_id") {
          const customerId = orItem.field.equalTo.value.stringValue;
          const customerArn = `arn:aws:profile:${customerDetails.Region}:${customerDetails.AWSAccountNo}:domains/${domainName}/profiles/${customerId}`;
          orItem.field.equalTo.value.stringValue = customerArn;
          console.log("Updated customer ARN:", customerArn);
        }
      });
    }
  });
  console.log(JSON.stringify(filterObj));
  return filterObj;
}

async function formatCasesResponse(casesResp, userId) {
  if (casesResp.cases.length === 0) {
    return { statusCode: 204, body: JSON.stringify({ message: 'No cases found!' }) };
  }

  const responseBody = {
    cases: await addAssignedToToCases(casesResp.cases, userId)
  };

  if (casesResp.nextToken) {
    responseBody.nextToken = casesResp.nextToken;
  }

  console.log({ responseBody });
  return { statusCode: 200, body: JSON.stringify({ responseBody }) };
}

async function getCustomerDetails(userId) {
  let conDB;
  try {
    const customerId = await rds.decrypt(userId);
    const sql = `SELECT Region, AWSAccountNo, AWSConnectNo from OmniCustomerDetails where AWSCustomerID = ?`;
    conDB = await rds.createConnectionwithDB("omningage", false);
    const result = await rds.getRecordFromRDS(conDB, sql, [customerId]);
    await rds.endConnection(conDB);
    console.log("Customer Details:", result);
    return result;
  } catch (error) {
    console.log("Error getting customer Details", error);
    await rds.endConnection(conDB);
    return [];
  }
}

async function getConnectCasesClient(userId) {
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({ stsResponse });
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      return new ConnectCasesClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      return new ConnectCasesClient({ region: stsResponse?.Region });
    }
  } catch (error) {
    console.log("Error while getting Connect Cases Client", { error, userId });
    throw error;
  }
}
function extractDomainId(ARN) {
  const regex = /domain\/([0-9a-zA-Z-]{36})/;
  const domainId = ARN.match(regex)?.[1];
  if (domainId) {
    return domainId;
  } else {
    throw new Error("ID not found in the provided ARN.");
  }
}

async function addAssignedToToCases(cases, userId) {
  try {
    const assignedAgentIds = cases
      .map(Case => {
        const assignedField = Case.fields?.find(field => field.id === "assigned_user");
        if (assignedField?.value?.stringValue) {
          return assignedField.value.stringValue.split("agent/").pop();
        }
        return null;
      })
      .filter(Boolean);

    const uniqueAgentIds = [...new Set(assignedAgentIds)];
    let userMap = {};

    if (uniqueAgentIds.length > 0) {
      const conDB = await rds.createConnectionwithDB(userId, true);
      const sql = `SELECT UserId, FirstName, LastName FROM Users WHERE UserId IN (?)`;
      const rows = await rds.getRecordFromRDS(conDB, sql, [uniqueAgentIds]);
      await rds.endConnection(conDB);

      userMap = rows.reduce((map, user) => {
        map[user.UserId] = `${user.FirstName} ${user.LastName}`;
        return map;
      }, {});
    }

    return cases.map(item => {
      const assignedToField = item.fields?.find(field => field.id === "assigned_user");
      const agentId = assignedToField?.value?.stringValue?.split("agent/").pop();

      return {
        ...item,
        assignedToUserId: agentId || null,
        assignedToUserName: agentId ? userMap[agentId] || null : null
      };
    });
  } catch (error) {
    console.error("Error adding assignee name in cases:", error);
    throw error;
  }
}

function getSchemaObject() {
  return Joi.object().keys({
    nextToken: Joi.string().allow(''),
    searchTerm: Joi.string().allow(''),
    filter: Joi.alternatives().try(
      Joi.string().allow(''),
      Joi.object({
        andAll: Joi.array().items(
          Joi.object({
            orAll: Joi.array().items(
              Joi.object({
                field: Joi.object({
                  equalTo: Joi.object({
                    id: Joi.string().required(),
                    value: Joi.object({
                      stringValue: Joi.string().required()
                    }).required()
                  }).optional(),
                  greaterThanOrEqualTo: Joi.object({
                    id: Joi.string().required(),
                    value: Joi.object({
                      stringValue: Joi.string().required()
                    }).required()
                  }).optional(),
                  lessThanOrEqualTo: Joi.object({
                    id: Joi.string().required(),
                    value: Joi.object({
                      stringValue: Joi.string().required()
                    }).required()
                  }).optional(),
                }).required()
              })
            ).required()
          })
        ).required()
      })
    ).allow(''),
  });
}