const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const sqs = new SQSClient();
const rds = require("rds");
const Joi = require("rds/node_modules/joi");
let conDB;

exports.handler = async (event, context, callback) => {
  console.log("Event Body", event.body);
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
      Announcement: Joi.string().required(),
      Type: Joi.string().required(),
      RoutingProfiles: Joi.array().items(Joi.string().required()).min(1).required(),
      StartDateTime: Joi.date().iso().required(),
      ExpiryDateTime: Joi.date().iso().greater(Joi.ref('StartDateTime')).required(),
      CreatedBy: Joi.string().required(),
      UpdatedBy: Joi.string().required(),
      EventType: Joi.string().optional(),
      Module: Joi.string().optional(),
      SubModule: Joi.string().optional(),
      Reason: Joi.string().optional(),
      ConfigName: Joi.string().optional(),
    }).unknown(true);

    const requestBody = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { error, value } = schema.validate({ ...requestBody, ...event.headers });
    if (error) {
      return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", error.details);
    }

    conDB = await rds.createConnectionwithDB(value.userid, true);
    const timezone = await rds.getTimezone(conDB);
    if (!timezone) {
      await rds.endConnection(conDB);
      console.log("TimeZone not found!", timezone);
      throw new Error("TimeZone not found!");
    }
    const datePromises = [
      rds.formatTimezone(timezone, new Date(value.StartDateTime)),
      rds.formatTimezone(timezone, new Date(value.ExpiryDateTime))
    ]
    const [startTime, expiryTime] = await Promise.all(datePromises);
    value.startTime = startTime;
    value.expiryTime = expiryTime;


    const announcementId = await createAnnouncement(value);
    await rds.endConnection(conDB);

    let timeDifferenceInSeconds = Math.floor((new Date(value.StartDateTime) - Date.now()) / 1000);

    const promises = [updateUserIdInCache(value.userid)];
    if (timeDifferenceInSeconds < 900) {
      const SqsData = {
        Id: announcementId,
        UserId: value.userid,
        Action: "newNotification"
      };

      if (timeDifferenceInSeconds < 1) {
        timeDifferenceInSeconds = 0;
      }
      promises.push(pushAnnouncementsInSQS(SqsData, timeDifferenceInSeconds));
    }
    await Promise.all(promises);

    await sendAuditEventToSQS({
      userid: value.userid,
      name: value.ConfigName || value.Announcement,
      createdBy: value.CreatedBy,
      EventType: value.EventType,
      Module: value.Module,
      SubModule: value.SubModule,
      Reason: value.Reason
    });

    const responseBody = {
      Id: announcementId,
      Announcement: value.Announcement,
      Type: value.Type,
      RoutingProfiles: value.RoutingProfiles,
      StartDateTime: startTime,
      ExpiryDateTime: expiryTime,
      CreatedBy: value.CreatedBy,
    };
    return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Announcement has been created successfully.", responseBody);
  }
  catch (error) {
    console.log("Error while creating Announcement:", { error, event: event.body });
    if (conDB) {
      await rds.endConnection(conDB);
    }
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error!");
  }
};

// Insert announcements with associations
const createAnnouncement = async (data) => {
  try {
    const createAnnouncement = `
            INSERT INTO Announcements (Announcement, Type, StartDateTime, ExpiryDateTime, CreatedBy)
            VALUES (?, ?, ?, ?, ?);
        `;
    const announcementData = [
      data.Announcement,
      data.Type,
      data.startTime,
      data.expiryTime,
      data.CreatedBy
    ];

    const result = await rds.getRecordFromRDS(conDB, createAnnouncement, announcementData);
    const announcementId = result.insertId;

    if (data.RoutingProfiles && data.RoutingProfiles.length > 0) {
      const placeholders = data.RoutingProfiles.map(() => '(?, ?)').join(',');
      const associateRoutingProfileSQL = `
                INSERT INTO Announcements_RoutingProfile (AnnouncementId, RoutingProfileId)
                VALUES ${placeholders};
            `;
      const flatValues = data.RoutingProfiles.flatMap(routingProfileId => [announcementId, routingProfileId]);
      await rds.getRecordFromRDS(conDB, associateRoutingProfileSQL, flatValues);
    }

    return announcementId;
  } catch (error) {
    console.log("Error while inserting Announcement in DB:", { error, data });
    await rds.endConnection(conDB);
    throw error;
  }
};


const pushAnnouncementsInSQS = async (announcementData, delay) => {
  try {
    const params = {
      DelaySeconds: delay,
      MessageBody: JSON.stringify(announcementData),
      QueueUrl: process.env.queueUrl,
    };
    const command = new SendMessageCommand(params);
    await sqs.send(command);
  }
  catch (error) {
    console.error('Error sending message: ', { error, announcementData, delay });
    throw error;
  }
};

const updateUserIdInCache = async (userId) => {
  let client;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    let customerIds = await client.get('customers');
    let customerSet = new Set(customerIds ? JSON.parse(customerIds) : []);

    // Ensure only one unique userId per customer
    customerSet.add(userId);

    await client.set('customers', JSON.stringify([...customerSet]));
    await client.quit();
  } catch (error) {
    console.error('Error updating customerId in cache:', { error, userId });
    if (client) await client.quit();
    throw error;
  }
};

const sendAuditEventToSQS = async (data) => {
  if (data.EventType && data.Module) {
    const auditMessage = {
      UserId: data.userid,
      DateCreated: new Date().toISOString(),
      Name: data.name,
      CreatedBy: data.createdBy,
      EventType: data.EventType,
      Module: data.Module,
      SubModule: data.SubModule,
      Reason: data.Reason || "Created Announcement"
    };
    const messageId = `${data.Module}_${data.SubModule}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
    const params = {
      MessageBody: JSON.stringify(auditMessage),
      QueueUrl: process.env.auditSQSurl,
      MessageGroupId: `${data.Module}_${data.SubModule}`,
      MessageDeduplicationId: messageId
    };
    try {
      const command = new SendMessageCommand(params);
      await sqs.send(command);
      console.log("Audit log sent to SQS for Create");
    } catch (sqsError) {
      console.error("SQS send error:", sqsError);
    }
  }
};
