const rds = require("rds");

const CHUNK_SIZE = 1000;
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
 * Stored timestamps (EventTimestamp) are in the customer's timezone, while
 * retention is measured from "now". We take the instant (now - retention_days)
 * and format it into the customer's timezone so the comparison is consistent.
 */
const getCutoffThreshold = async (timezone, retentionDays) => {
  const cutoffInstant = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  return rds.formatTimezone(timezone, cutoffInstant);
};

/**
 * Get the purge boundary (min and max id) for records older than the retention threshold
 */
const getPurgeBoundaries = async (conDB, cutoffThreshold) => {
  const query = `
    SELECT
      MIN(id) AS minId,
      MAX(id) AS maxPurgeId,
      MIN(EventTimestamp) AS startDate,
      MAX(EventTimestamp) AS endDate
    FROM Reporting_User_Event_Detail
    WHERE EventTimestamp < ?
  `;

  const result = await rds.getRecordFromRDS(conDB, query, [cutoffThreshold]);
  const row = result?.[0];

  return {
    minId: row?.minId ?? null,
    maxPurgeId: row?.maxPurgeId ?? null,
    startDate: row?.startDate ?? null,
    endDate: row?.endDate ?? null
  };
};

/**
 * Delete a chunk of records by primary key range.
 * The EventTimeStamp predicate is re-asserted so that only records older than the
 * retention cutoff are deleted — the id range is used solely for batching and does
 * not guarantee time ordering (event timestamps can arrive out of order).
 */
const deleteChunk = async (conDB, currentId, chunkMaxId, cutoffThreshold) => {
  const deleteQuery = `
    DELETE FROM Reporting_User_Event_Detail
    WHERE Id >= ? AND Id < ? AND EventTimeStamp < ?
  `;

  const result = await rds.getRecordFromRDS(conDB, deleteQuery, [currentId, chunkMaxId, cutoffThreshold]);
  return result?.affectedRows ?? 0;
};

/**
 * Execute batched deletion of user event records
 */
const executeBatchedDeletion = async (params) => {
  const { conDB, tenantId, minId, maxPurgeId, startDate, endDate, context, cutoffThreshold } = params;
  let currentId = minId;
  let totalDeleted = 0;

  while (currentId <= maxPurgeId) {
    // Lambda timeout guard
    if (context.getRemainingTimeInMillis() < LAMBDA_TIMEOUT_BUFFER_MS) {
      console.log(`[INFO] Tenant ${tenantId}: Approaching Lambda timeout. Stopping safely. Total deleted so far: ${totalDeleted}`);
      break;
    }

    const chunkMaxId = Math.min(currentId + CHUNK_SIZE, maxPurgeId + 1);
    const deleted = await deleteChunk(conDB, currentId, chunkMaxId, cutoffThreshold);
    totalDeleted += deleted;

    console.log(`[INFO] Tenant ${tenantId}: Deleted ${deleted} records of user_events from ${startDate} to ${endDate} at ${new Date().toISOString()}.`);

    currentId = chunkMaxId;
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

    console.log(`[INFO] Tenant ${tenantId}: Purge User Events Lambda invoked. Retention: ${retention_days} days.`);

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

    // Get purge boundaries
    const { minId, maxPurgeId, startDate, endDate } = await getPurgeBoundaries(conDB, cutoffThreshold);

    // If no eligible records, log and exit cleanly
    if (minId === null || maxPurgeId === null) {
      console.log(`[INFO] Tenant ${tenantId}: No records found for deletion. Retention period: ${retention_days} days.`);
      await rds.endConnection(conDB);
      return;
    }

    console.log(`[INFO] Tenant ${tenantId}: Purge range — min id: ${minId}, max purgeable id: ${maxPurgeId}`);

    // Execute batched deletion
    const totalDeleted = await executeBatchedDeletion({conDB, tenantId, minId, maxPurgeId, startDate, endDate, context, cutoffThreshold});

    // Close database connection
    await rds.endConnection(conDB);
    conDB = null;

    console.log(`[INFO] Tenant ${tenantId}: Purge complete. Total records deleted: ${totalDeleted}`);

  } catch (error) {
    console.error(`[ERROR] Tenant ${tenantId}: Purge User Events failed. Message: ${error.message}. Stack: ${error.stack}`);

    // Ensure database connection is closed on error
    if (conDB) {
        await rds.endConnection(conDB);
    }
    throw error;
  }
};
