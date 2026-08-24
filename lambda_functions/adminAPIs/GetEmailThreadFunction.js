const rds = require("rds");
const { S3Client, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const s3Client = new S3Client();

async function processActivity(activity, customerId) {
  const act = {
    activityId: activity.ActivityId,
    activityTime: activity.ActivityTime,
    text: activity.TEXT,
    type: activity.Type,
    messageId: activity.MessageId,
    messageIdOutlook: activity.OutlookMessageID
  };

  let conversationId = null;
  if (activity.Attributes) {
    act.att = JSON.parse(activity.Attributes);
    act.att.to = act.att.to.map(toEmails => toEmails.toLowerCase());
    conversationId = act?.att?.conversationId;
  }

  if (activity.AttachmentsUrl == null) {
    act.attachments = [];
    act.attachmentsToPreview = [];
  } else {
    act.attachments = activity.AttachmentsUrl;
    const attachmentKeys = parseAttachmentKeys(activity.AttachmentsUrl);
    console.log({attachmentKeys});
    const attachmentsToPreview = await getSignedUrlsFromS3(attachmentKeys, conversationId, customerId);
    act.attachmentsToPreview = attachmentsToPreview.map(item => ({
      attachmentName: item.filename,
      attachmentURL: item.signedUrl
    }));
  }

  return { act, conversationId };
}

function updateThreadEmails(Thread, allActivities) {
  if (allActivities.length === 2) {
    const lastAgentRecord = allActivities.reverse().find(record => record.type === "agent");
    console.log(lastAgentRecord);
    if (lastAgentRecord) {
      const { from, to } = lastAgentRecord.att;
      Thread.ToEmail = Array.isArray(from) ? from[0] : from;
      Thread.FromEmail = to[0];
      console.log("From:", from);
      console.log("To:", to);
      return;
    }
    console.log("No agent found.");
    allActivities.reverse();
  }

  const lastCustomerRecord = allActivities.reverse().find(record => record.type === "customer");
  if (lastCustomerRecord) {
    const { from, to } = lastCustomerRecord.att;
    Thread.FromEmail = from[0];
    Thread.ToEmail = to[0];
    console.log("From:", from);
    console.log("To:", to);
  } else {
    console.log("No customer records found.");
  }
}

function buildResponse(Thread, Act, conversationId) {
  return {
    threadId: Thread.ThreadId,
    toEmail: Thread.ToEmail,
    fromEmail: Thread.FromEmail,
    subject: Thread.Subject,
    conversationId: conversationId,
    dateTime: Thread.DateTime,
    ParentThreadId: Thread.ParentThreadId,
    activities: Act,
    isActive: Thread.IsActive !== 0
  };
}

exports.handler = async (event, context, callback) => {
  console.log("E", event);
  const UserId = event?.headers?.userid;
  const customerId = rds.decrypt(UserId);
  const conDB = await rds.createConnectionwithDB(UserId, true);
  const ThreadId = event?.queryStringParameters?.threadId ? event.queryStringParameters.threadId : null;
  console.log("ThreadId: ", ThreadId);
  const response = rds.response;

  try {
    console.log("in try");
    const query = `SELECT ThreadId, ToEmail, FromEmail, Subject, DateTime, IsActive,ParentThreadId     
                 FROM Email_Thread
                 where ThreadId = ${ThreadId};`;
    console.log("query: ", query);
    const transcript = await rds.getRecordFromRDS(conDB, query);
    console.log({ transcript });
    console.log("LENGTH", transcript.length);

    if (transcript.length === 0) {
      response.statusCode = 404;
      response.body = JSON.stringify({ message: "No thread found" });
      return response;
    }

    const Thread = transcript[0];
    console.log({ Thread });

    const activityQuery = `SELECT ActivityId, ActivityTime, TEXT, Attributes, Type, MessageId, AttachmentsUrl,OutlookMessageID
    FROM Email_Activity
    WHERE ThreadId = ${ThreadId}`;
    console.log("query: ", activityQuery);
    const Activities = await rds.getRecordFromRDS(conDB, activityQuery);
    console.log({ transcript: Activities });
    console.log("LENGTH", Activities.length);

    const Act = [];
    let conversationId = null;
    for (const activity of Activities) {
      console.log({ check: activity });
      const { act, conversationId: convId } = await processActivity(activity, customerId);
      if (convId) conversationId = convId;
      Act.push(act);
    }

    const allActivities = JSON.parse(JSON.stringify(Act));
    updateThreadEmails(Thread, allActivities);

    const Response = buildResponse(Thread, Act, conversationId);
    console.log({ Response });
    response.statusCode = 200;
    response.body = JSON.stringify(Response);
  } catch (error) {
    console.log("ERROR", error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    callback(null, response);
  } finally {
    await rds.endConnection(conDB);
  }
  return response;
};

function parseAttachmentKeys(attachmentsUrl) {
  try {
    // Try parsing as JSON array first (new format: ["key1","key2"])
    const parsed = JSON.parse(attachmentsUrl);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (error) {
    // Not valid JSON, handle as legacy format
    console.log("AttachmentsUrl is not a valid JSON array, trying legacy format: ", error, attachmentsUrl);  
  }
  
  // Legacy format: [key1,key2] or [key1, key2]
  const trimmed = attachmentsUrl.slice(1, -1);
  if (!trimmed) return [];
  return trimmed.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
}

async function checkS3KeyExists(key) {
  try {
    await s3Client.send(new HeadObjectCommand({
      Bucket: process.env.EmailBucket,
      Key: key
    }));
    return true;
  } catch (error) {
    console.log("S3 Key does not exist: ", {error, key});
    return false;
  }
}

async function resolveS3Key(item, conversationId, customerId) {
  const trimmedKey = item.trim();
  
  if (!conversationId) {
    return trimmedKey;
  }

  const primaryKey = `${customerId}/${conversationId}/${trimmedKey}`;
  if (await checkS3KeyExists(primaryKey)) {
    return primaryKey;
  }

  console.log("First attachment key not found, trying legacy key: ", trimmedKey);
  if (await checkS3KeyExists(trimmedKey)) {
    return trimmedKey;
  }

  console.log("Attachment not found at either key, skipping: ", trimmedKey);
  return null;
}

async function generateSignedUrl(key, filename) {
  const command = new GetObjectCommand({
    Bucket: process.env.EmailBucket,
    Key: key
  });
  console.log({ command });
  const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 604800 });
  return { filename, signedUrl };
}

async function getSignedUrlsFromS3(attachmentKeys, conversationId, customerId) {
  const signedUrlsList = [];
  console.log(attachmentKeys, typeof attachmentKeys);
  try {
    if (attachmentKeys.length > 0) {
      for (const item of attachmentKeys) {
        const resolvedKey = await resolveS3Key(item, conversationId, customerId);
        if (resolvedKey) {
          const signedUrlData = await generateSignedUrl(resolvedKey, item);
          signedUrlsList.push(signedUrlData);
        }
      }
    }
  } catch (error) {
    console.log('Error while generating signed URLs for attachments', error);
  }
  return signedUrlsList;
}
