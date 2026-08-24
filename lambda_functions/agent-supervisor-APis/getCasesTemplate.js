const { ConnectCasesClient, GetTemplateCommand, GetLayoutCommand, BatchGetFieldCommand, ListFieldOptionsCommand } = require("@aws-sdk/client-connectcases");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;
  const schema = Joi.object().keys({
    templateId: Joi.string().required()
  });
  const templateId = event.pathParameters.templateId;
  const values = schema.validate({ ...event.pathParameters });
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }
  const response = rds.response;
  try {
    const client = await getConnectCasesClient(UserId);
    const conDB = await rds.createConnectionwithDB(UserId, true);
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = 'CasesDomainARN'`;
    const result = await rds.getRecordFromRDS(conDB, query);
    await rds.endConnection(conDB);
    if (result.length > 0 && result[0].value) {
      const domainId = extractDomainId(result[0].value);
      const params = {
        domainId: domainId,
        templateId: templateId
      };
      const command = new GetTemplateCommand(params);
      const templateResp = await client.send(command);
      let templateDetails = {};
      if (templateResp) {
        const layoutId = Object.values(templateResp.layoutConfiguration)[0];
        const fields = await getLayoutDetails(client, layoutId, domainId);
        let templateFields = await getTemplateFields(client, fields, domainId);
        templateFields = addRequiredFieldsInResponse(templateFields, templateResp.requiredFields);
        templateFields = await ListFieldsOptions(client, domainId, templateFields);
        templateDetails.templateFields = templateFields;
        templateDetails.name = templateResp.name;
        templateDetails.templateId = templateResp.templateId;
        templateDetails.description = templateResp.description;
        response.statusCode = 200;
        response.body = JSON.stringify({ templateDetails });
      } else {
        response.statusCode = 204;
        response.body = JSON.stringify({ message: 'Template details not found' });
      }
    } else {
      response.statusCode = 404;
      response.body = JSON.stringify({ message: 'Case Domain ARN not found!' });
    }
    callback(null, response);
  } catch (error) {
    console.log("Error getting cases template:", { error, event: event.pathParameters });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({ error: error.message || "Internal Server Error" });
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
    console.log("Error getting Connect Cases Client", { error, userId });
  }
}

async function getLayoutDetails(client, layoutId, domainId) {
  const params = {
    domainId: domainId,
    layoutId: layoutId
  };
  const command = new GetLayoutCommand(params);
  const layoutDetails = await client.send(command);
  const topPanelFields = layoutDetails.content.basic.topPanel.sections[0].fieldGroup.fields;
  const moreInfoFields = layoutDetails.content.basic.moreInfo.sections[0].fieldGroup.fields;
  const fieldDetails = moreInfoFields.length > 0 ? topPanelFields.concat(moreInfoFields) : topPanelFields;
  return fieldDetails.map(field => ({ id: field.id }));
}

async function getTemplateFields(client, fields, domainId) {
    const defaultFields = [
        {
            "id": "title"
        },
        {
            "id": "status"
        }
    ];
    const templateFields = fields.length ? fields : defaultFields;
  const params = {
    domainId: domainId,
    fields: templateFields
  };
  const command = new BatchGetFieldCommand(params);
  const fieldsResp = await client.send(command);
  return fieldsResp.fields;
}

async function ListFieldsOptions(client, domainId, templateFields) {
  const fieldIds = templateFields.filter(field => field.type === "SingleSelect").map(field => field.fieldId);

  const promises = fieldIds.map(async fieldId => {
    const params = {
      domainId: domainId,
      fieldId: fieldId
    };
    const command = new ListFieldOptionsCommand(params);
    const response = await client.send(command);
    return { fieldId, options: response.options };
  });
  const responses = await Promise.all(promises);
  responses.forEach(({ fieldId, options }) => {
    templateFields.forEach(field => {
      if (field.fieldId === fieldId) {
        field.options = options;
      }
    });
  });
  templateFields.forEach(field => {
    if (field.hasOwnProperty('fieldArn')) {
      delete field.fieldArn;
    }
  });
  return templateFields;
}

function extractDomainId(ARN) {
  const regex = /domain\/([0-9a-zA-Z-]{36})/;
  const domainId = ARN.match(regex)?.[1];
  if (domainId) {
    return domainId;
  } else {
    console.log("Domain ID not found in the provided ARN:", ARN)
    throw new Error("Domain ID not found in the provided ARN!");
  }
}

function addRequiredFieldsInResponse(templateFields, requiredFields) {
  const reqFields = requiredFields.map(field => field.fieldId);
  templateFields.forEach(field => {
    if (reqFields.includes(field.fieldId)) {
      field.required = true;
    }
  });
  return templateFields;
}
