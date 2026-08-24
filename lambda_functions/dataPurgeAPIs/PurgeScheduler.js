const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const rds = require("rds");

const sqs = new SQSClient();

// ─── Helper Functions ─────────────────────────────────────────────────────────

/**
 * Get the current UTC time as an HH:MM:SS string
 */
const getCurrentUTCTime = () => {
  const now = new Date();
  const hours = String(now.getUTCHours()).padStart(2, "0");
  const minutes = String(now.getUTCMinutes()).padStart(2, "0");
  const seconds = String(now.getUTCSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
};

/**
 * Check if the current UTC time falls within the desired hours window.
 * Both desired_hours_start and desired_hours_end are stored in UTC.
 */
const isWithinDesiredHours = (currentTime, desiredStart, desiredEnd) => {
  const normalizeTime = (time) => {
    if (typeof time === "string") return time;
    if (time?.toString) return time.toString();
    return "00:00:00";
  };

  const current = normalizeTime(currentTime);
  const start = normalizeTime(desiredStart);
  const end = normalizeTime(desiredEnd);

  // Handle overnight windows (e.g., start=22:00:00, end=06:00:00)
  if (start > end) {
    return current >= start || current <= end;
  }

  // Standard window (e.g., start=02:00:00, end=06:00:00)
  return current >= start && current <= end;
};

/**
 * Resolve SaaS identity (accountId, region) from the Lambda ARN
 */
const resolveSaasIdentity = (arn) => {
  if (!arn || typeof arn !== "string") {
    const msg = "[ERROR] Unable to resolve SaaS identity from invokedFunctionArn — ARN is missing or invalid";
    console.error(msg, { arn });
    throw new Error(msg);
  }

  const parts = arn.split(":");
  if (parts.length < 5 || parts[0] !== "arn" || parts[1] !== "aws") {
    const msg = "[ERROR] Unable to resolve SaaS identity from invokedFunctionArn — unexpected ARN structure";
    console.error(msg, { arn, segments: parts.length });
    throw new Error(msg);
  }

  const region = parts[3];
  const accountId = parts[4];

  if (!region || !accountId) {
    const msg = "[ERROR] Unable to resolve SaaS identity from invokedFunctionArn — region or accountId could not be extracted";
    console.error(msg, { arn, region, accountId });
    throw new Error(msg);
  }

  return { region, accountId };
};

/**
 * Fetch tenants deployed in the same SaaS layer with their purge configurations
 */
const fetchTenantConfigurations = async (saasAccountId, saasRegion) => {
  try {
      const query = `
    SELECT 
      ocd.AWSCustomerID as tenant_id,
      dpc.retention_days,
      dpc.desired_hours_start,
      dpc.desired_hours_end,
      dpc.is_enabled
    FROM OmniCustomerDetails ocd
    LEFT JOIN data_purge_config dpc ON ocd.AWSCustomerID = dpc.tenant_id
    WHERE ocd.SaaSAccountID = ?
      AND ocd.SaaSAccountRegion = ?
      AND ocd.SaaSAccountID IS NOT NULL
      AND ocd.SaaSAccountRegion IS NOT NULL
  `;
    // Connect to user_accounts master database
    const conDB = await rds.createConnectionwithDB("omningage", false);
  const results = await rds.getRecordFromRDS(conDB, query, [saasAccountId, saasRegion]);
  await rds.endConnection(conDB);
  return results || [];
  } catch (error) {
    console.error("[ERROR] Failed to fetch tenant configuration from DB:", error.message, error.stack);
    throw error;
  }
};

/**
 * Publish a message to the specified SQS queue
 */
const publishToSQS = async (queueUrl, tenantId, retentionDays) => {
  const messageBody = JSON.stringify({
    tenant_id: tenantId,
    retention_days: retentionDays,
    scheduled_at: new Date().toISOString()
  });

  const params = {
    QueueUrl: queueUrl,
    MessageBody: messageBody
  };

  const command = new SendMessageCommand(params);
  await sqs.send(command);
};

/**
 * Evaluate a single tenant and publish to SQS if eligible
 */
const evaluateTenant = async (tenant, currentTime, userEventsSqsUrl, ctrEventsSqsUrl) => {
  const { tenant_id, retention_days, desired_hours_start, desired_hours_end, is_enabled } = tenant;

  // Skip tenants without purge configuration
  if (retention_days === null || retention_days === undefined) {
    console.log(`[INFO] Tenant ${tenant_id}: No purge configuration found. Skipping.`);
    return { status: "skipped", reason: "no_config" };
  }

  // Check if purging is enabled
  if (!is_enabled || is_enabled === 0) {
    console.log(`[INFO] Tenant ${tenant_id}: Data purge is disabled. Skipping.`);
    return { status: "skipped", reason: "disabled" };
  }

  // Check if current UTC time is within the desired hours window (stored in UTC)
  if (!isWithinDesiredHours(currentTime, desired_hours_start, desired_hours_end)) {
    console.log(`[INFO] Tenant ${tenant_id}: Outside desired hours window (${desired_hours_start} - ${desired_hours_end} UTC). Current UTC: ${currentTime}. Skipping.`);
    return { status: "skipped", reason: "outside_hours" };
  }

  // Tenant is eligible - publish to both SQS queues
  console.log(`[INFO] Tenant ${tenant_id}: Eligible for data purge. Retention: ${retention_days} days. Publishing to SQS queues.`);

  try {
    await publishToSQS(userEventsSqsUrl, tenant_id, retention_days);
    console.log(`[INFO] Tenant ${tenant_id}: Published to User Events SQS.`);
  } catch (error) {
    console.error(`[ERROR] Tenant ${tenant_id}: Failed to publish to User Events SQS.`, error.message);
  }

  try {
    await publishToSQS(ctrEventsSqsUrl, tenant_id, retention_days);
    console.log(`[INFO] Tenant ${tenant_id}: Published to CTR Events SQS.`);
  } catch (error) {
    console.error(`[ERROR] Tenant ${tenant_id}: Failed to publish to CTR Events SQS.`, error.message);
  }

  return { status: "published", tenant_id, retention_days };
};

// ─── Main Handler ─────────────────────────────────────────────────────────────

exports.handler = async (event, context) => {
  console.log("[INFO] Purge Scheduler Lambda invoked at:", new Date().toISOString());

  try {
    const userEventsSqsUrl = process.env.PURGE_USER_EVENTS_SQS_URL;
    const ctrEventsSqsUrl = process.env.PURGE_CTR_EVENTS_SQS_URL;

    if (!userEventsSqsUrl || !ctrEventsSqsUrl) {
      console.error("[ERROR] SQS queue URLs not configured. PURGE_USER_EVENTS_SQS_URL and PURGE_CTR_EVENTS_SQS_URL must be set.");
      return;
    }

    // Resolve SaaS identity from Lambda ARN
    const lambdaARN = context.invokedFunctionArn;
    const { region: saasRegion, accountId: saasAccountId } = resolveSaasIdentity(lambdaARN);
    console.log(`[INFO] SaaS Identity resolved => accountId: ${saasAccountId}, region: ${saasRegion}`);

    const currentTime = getCurrentUTCTime();
    console.log(`[INFO] Current UTC time: ${currentTime}`);



    // Fetch tenants in this SaaS layer with purge configurations
    const tenants = await fetchTenantConfigurations(saasAccountId, saasRegion);
    console.log(`[INFO] Found ${tenants.length} tenant(s) to evaluate.`);

    // Evaluate each tenant
    let publishedCount = 0;
    let skippedCount = 0;

    for (const tenant of tenants) {
      const result = await evaluateTenant(tenant, currentTime, userEventsSqsUrl, ctrEventsSqsUrl);
      if (result.status === "published") {
        publishedCount++;
      } else {
        skippedCount++;
      }
    }

    console.log(`[INFO] Purge Scheduler complete. Published: ${publishedCount}, Skipped: ${skippedCount}, Total: ${tenants.length}`);

  } catch (error) {
    console.error("[ERROR] Purge Scheduler failed:", error.message, error.stack);
    throw error;
  }
};
