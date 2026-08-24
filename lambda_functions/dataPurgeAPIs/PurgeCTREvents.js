const rds = require("rds");

const BATCH_SIZE = 500;
const LAMBDA_TIMEOUT_BUFFER_MS = 10000;

// ─── Helper Functions ─────────────────────────────────────────────────────────

/**
 * Parse the SQS message body to extract tenant_id and retention_days
 */
const parseMessage = (event) => {
  const record = event.Records[0];
  const body = JSON.parse(record.body);
  return {
    tenant_id: body.tenant_id,
    retention_days: body.retention_days
  };
};

/**
 * Compute the deletion cutoff threshold in the customer's configured timezone.
 * Stored timestamps (InitiationTimestamp) are in the customer's timezone, while
 * retention is measured from "now". We take the instant (now - retention_days)
 * and format it into the customer's timezone so the comparison is consistent.
 */
const getCutoffThreshold = async (timezone, retentionDays) => {
  const cutoffInstant = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  return rds.formatTimezone(timezone, cutoffInstant);
};

/**
 * Check if any contacts older than the retention threshold exist
 */
const checkEligibleRecords = async (conDB, cutoffThreshold) => {
  const query = `
    SELECT 
      COUNT(*) AS totalCount,
      MIN(InitiationTimestamp) AS startDate,
      MAX(InitiationTimestamp) AS endDate
    FROM Reporting_Call_Detail
    WHERE InitiationTimestamp < ?
  `;

  const result = await rds.getRecordFromRDS(conDB, query, [cutoffThreshold]);
  const row = result?.[0];

  return {
    totalCount: row?.totalCount ?? 0,
    startDate: row?.startDate ?? null,
    endDate: row?.endDate ?? null
  };
};

/**
 * Fetch a batch of ContactIds eligible for deletion
 */
const fetchContactBatch = async (conDB, cutoffThreshold) => {
  const query = `
    SELECT ContactId 
    FROM Reporting_Call_Detail 
    WHERE InitiationTimestamp < ? 
    LIMIT ?
  `;

  const result = await rds.getRecordFromRDS(conDB, query, [cutoffThreshold, BATCH_SIZE]);
  return result?.map(r => r.ContactId) || [];
};

/**
 * Delete related records for a batch of ContactIds within a transaction
 */
const deleteContactBatch = async (conDB, contactIds) => {
  const placeholders = contactIds.map(() => "?").join(",");

  // Start transaction
  await rds.getRecordFromRDS(conDB, "START TRANSACTION", []);

  try {
    // Delete from related tables first (foreign key order)
    await rds.getRecordFromRDS(conDB, `DELETE FROM Contact_Wrapup WHERE ContactId IN (${placeholders})`, contactIds);
    await rds.getRecordFromRDS(conDB, `DELETE FROM Contact_Tag WHERE ContactId IN (${placeholders})`, contactIds);
    await rds.getRecordFromRDS(conDB, `DELETE FROM Contact_Notes WHERE ContactId IN (${placeholders})`, contactIds);
    await rds.getRecordFromRDS(conDB, `DELETE FROM VoiceID_Result WHERE ContactId IN (${placeholders})`, contactIds);

    // Delete from main table
    await rds.getRecordFromRDS(conDB, `DELETE FROM Reporting_Call_Detail WHERE ContactId IN (${placeholders})`, contactIds);

    // Commit transaction
    await rds.getRecordFromRDS(conDB, "COMMIT", []);

    return contactIds.length;
  } catch (error) {
    // Rollback on failure
    await rds.getRecordFromRDS(conDB, "ROLLBACK", []);
    throw error;
  }
};

/**
 * Execute batched deletion of CTR records
 */
const executeBatchedDeletion = async (conDB, tenantId, cutoffThreshold, startDate, endDate, context) => {
  let totalDeleted = 0;

  while (true) {
    // Lambda timeout guard
    if (context.getRemainingTimeInMillis() < LAMBDA_TIMEOUT_BUFFER_MS) {
      console.log(`[INFO] Tenant ${tenantId}: Approaching Lambda timeout. Stopping safely. Total deleted so far: ${totalDeleted}`);
      break;
    }

    // Fetch next batch of ContactIds
    const contactIds = await fetchContactBatch(conDB, cutoffThreshold);

    if (contactIds.length === 0) {
      console.log(`[INFO] Tenant ${tenantId}: No more eligible contacts to delete.`);
      break;
    }

    // Delete the batch within a transaction
    const deleted = await deleteContactBatch(conDB, contactIds);
    totalDeleted += deleted;

    console.log(`[INFO] Tenant ${tenantId}: Deleted ${deleted} records of ctr_events from ${startDate} to ${endDate} at ${new Date().toISOString()}.`);
  }

  return totalDeleted;
};

// ─── Main Handler ─────────────────────────────────────────────────────────────

exports.handler = async (event, context) => {
  let conDB;
  let tenantId = "unknown";

  try {
    // Extract tenant_id and retention_days from SQS message
    const { tenant_id, retention_days } = parseMessage(event);
    tenantId = tenant_id;

    console.log(`[INFO] Tenant ${tenantId}: Purge CTR Events Lambda invoked. Retention: ${retention_days} days.`);

    // Connect to the tenant's database
    conDB = await rds.createConnectionwithDB(tenantId, false);

    // Fetch customer configured timezone (stored timestamps are in this timezone)
    const timezone = await rds.getTimezone(conDB);
    if (!timezone) {
      await rds.endConnection(conDB);
      console.log(`[INFO] Tenant ${tenantId}: TimeZone not found!`);
      throw new Error("TimeZone not found!");
    }

    // Compute the deletion cutoff threshold in the customer's timezone
    const cutoffThreshold = await getCutoffThreshold(timezone, retention_days);
    console.log(`[INFO] Tenant ${tenantId}: Deletion cutoff threshold (customer timezone): ${cutoffThreshold}`);

    // Check if any eligible records exist
    const { totalCount, startDate, endDate } = await checkEligibleRecords(conDB, cutoffThreshold);

    // If no eligible records, log and exit cleanly
    if (totalCount === 0) {
      console.log(`[INFO] Tenant ${tenantId}: No records found for deletion. Retention period: ${retention_days} days.`);
      await rds.endConnection(conDB);
      return;
    }

    console.log(`[INFO] Tenant ${tenantId}: Found ${totalCount} eligible CTR records for purge.`);

    // Execute batched deletion
    const totalDeleted = await executeBatchedDeletion(conDB, tenantId, cutoffThreshold, startDate, endDate, context);

    // Close database connection
    await rds.endConnection(conDB);
    conDB = null;

    console.log(`[INFO] Tenant ${tenantId}: Purge complete. Total contacts deleted: ${totalDeleted}`);

  } catch (error) {
    console.error(`[ERROR] Tenant ${tenantId}: Purge CTR Events failed. Message: ${error.message}. Stack: ${error.stack}`);

    // Ensure database connection is closed on error
    if (conDB) {
      await rds.endConnection(conDB);
    }

    throw error;
  }
};
