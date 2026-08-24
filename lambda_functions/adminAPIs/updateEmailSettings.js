const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();

exports.handler = async (event, context, callback) => {
  try {
    console.log("EVENT", event);

    const { userid } = event.headers;
    const rawBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = emailSettingsSchema.validate({ ...rawBody, userid });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }

    const conDB = await rds.createConnectionwithDB(userid, true);

    const { Id, configs } = value;
    const configsList = Array.isArray(configs) ? configs : [];

    const { earlyResponse, changedConfigEntries } = await resolveConfigsPrecheck(conDB, configsList, Id);
    if (earlyResponse) {
      return earlyResponse;
    }

    const { query, fields } = buildEmailConfigUpdateParts(value);
    console.log("SQL", query);
    await rds.getRecordFromRDS(conDB, query, fields);

    if (configsList.length > 0 && changedConfigEntries?.length > 0) {
      await sendAuditForChangedConfigEntries(changedConfigEntries, userid);
    }

    await rds.endConnection(conDB);

    const response = {
      statusCode: 200,
      message: "Email configurations Successfully Updated!",
    };
    return response;
  }
  catch (err) {
    const response = {
      statusCode: 200,
      err,
    };
    return response;
  }

};

// ai_generated_code: schema at module scope — same rules as previous inline schema
const emailSettingsSchema = Joi.object({
  userid: Joi.string().required(),
  EmailAutoResponseText: Joi.string(),
  EnableEmailAutoResponse: Joi.number(),
  EmailCC_BCCEnabled: Joi.number(),
  EnableEmailTranscript: Joi.number(),
  ForwardEmailAddressFreeInput: Joi.number(),
  EnableEmailForwardingList: Joi.number(),
  EnableEmailSubject: Joi.number(),
  Id: Joi.number().required(),
  configs: Joi.array()
    .items(
      Joi.object({
        value: Joi.alternatives().try(Joi.number(), Joi.string()).allow(null, ""),
        role: Joi.string().allow(null, "").optional(),
        Module: Joi.string().optional(),
        SubModule: Joi.string().optional(),
        ConfigName: Joi.string().optional(),
        EventType: Joi.string().optional(),
        createdBy: Joi.string().optional(),
        Reason: Joi.string().optional(),
      })
    )
    .optional(),
}).unknown(true);

// ai_generated_code: compare configs[] entries to Email_Config row (same Id) before update
function getEmailConfigEntriesChangedFromDb(configs, emailRow) {
  if (!configs || configs.length === 0) {
    return null;
  }
  if (!emailRow) {
    return configs;
  }
  const changed = [];
  for (const c of configs) {
    const col = c.ConfigName;
    if (!col || !Object.prototype.hasOwnProperty.call(emailRow, col)) {
      changed.push(c);
      continue;
    }
    const dbVal = emailRow[col];
    if (String(dbVal ?? "") !== String(c.value ?? "")) {
      changed.push(c);
    }
  }
  return changed;
}

// ai_generated_code: fetch row + 304 or changed list (extracted from handler for cognitive complexity)
async function resolveConfigsPrecheck(conDB, configsList, Id) {
  if (configsList.length === 0) {
    return { earlyResponse: null, changedConfigEntries: null };
  }
  const emailRows = await rds.getRecordFromRDS(conDB, "SELECT * FROM Email_Config WHERE Id = ?", [Id]);
  const emailRow = emailRows?.[0];
  const changedConfigEntries = getEmailConfigEntriesChangedFromDb(configsList, emailRow);
  if (changedConfigEntries.length === 0) {
    await rds.endConnection(conDB);
    return {
      earlyResponse: {
        statusCode: 200,
        message: "No configuration changes detected.",
      },
      changedConfigEntries: null,
    };
  }
  return { earlyResponse: null, changedConfigEntries };
}

// ai_generated_code: same UPDATE Email_Config SET ... branch as handler
function buildEmailConfigUpdateParts(value) {
  const {
    EmailAutoResponseText,
    EnableEmailAutoResponse,
    EmailCC_BCCEnabled,
    Id,
    EnableEmailTranscript,
    ForwardEmailAddressFreeInput,
    EnableEmailForwardingList,
    EnableEmailSubject,
  } = value;

  let query = 'UPDATE Email_Config SET';
  const fields = [];
  if (EmailAutoResponseText) {
    fields.push(EmailAutoResponseText);
    query += ` EmailAutoResponseText = ?,`;
  }
  if (EnableEmailTranscript === 0 || EnableEmailTranscript === 1) {
    query += ` EnableEmailTranscript = ${EnableEmailTranscript},`;
  }
  if (EnableEmailAutoResponse === 0 || EnableEmailAutoResponse === 1) {
    query += ` EnableEmailAutoResponse = ${EnableEmailAutoResponse},`;
  }
  if (EmailCC_BCCEnabled === 0 || EmailCC_BCCEnabled === 1) {
    query += ` EmailCC_BCCEnabled = ${EmailCC_BCCEnabled},`;
  }
  if (ForwardEmailAddressFreeInput === 0 || ForwardEmailAddressFreeInput === 1) {
    query += ` ForwardEmailAddressFreeInput = ${ForwardEmailAddressFreeInput},`;
  }
  if (EnableEmailForwardingList === 0 || EnableEmailForwardingList === 1) {
    query += ` EnableEmailForwardingList = ${EnableEmailForwardingList},`;
  }
  if (EnableEmailSubject === 0 || EnableEmailSubject === 1) {
    query += ` EnableEmailSubject = ${EnableEmailSubject},`;
  }

  query = query.slice(0, -1);
  query = `${query} where Id=?`;
  fields.push(Id);
  return { query, fields };
}

// ai_generated_code: sequential SQS audits for changed config rows only
async function sendAuditForChangedConfigEntries(changedConfigEntries, userid) {
  if (!changedConfigEntries?.length) {
    return;
  }
  for (const entry of changedConfigEntries) {
    await sendAuditEventToSQS(entry, userid);
  }
}

async function sendAuditEventToSQS(data, userid) {
  if (data.EventType && data.Module) {
    const auditMessage = {
      UserId: userid,
      DateCreated: new Date().toISOString(),
      Name: data.ConfigName,
      CreatedBy: data.createdBy,
      EventType: data.EventType,
      Module: data.Module,
      SubModule: data.SubModule,
      Reason: data.Reason || "Updated Email Settings"
    };

    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.queueUrl,
      MessageGroupId: `${data.Module}_${data.SubModule}`,
      MessageDeduplicationId: messageId
    };

    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
      // Don't fail the main operation if audit logging fails
    }
  }
}