const rds = require("rds");

exports.handler = async (event, context, callback) => {
  try {
    let cachedData = await getDataFromRedis();
    if (cachedData) {
      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "Version release items fetched successfully.",
        cachedData
      );
    }

    const results = await fetchReleaseItemsAndUpdateCache();

    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "Release notes fetched successfully.",
      results
    );
  } catch (error) {
    console.error("Error in getVersionReleaseItems lambda:", { error, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};

async function fetchReleaseItemsAndUpdateCache() {
  try {
    console.log("Fetching data from database");
    const sql = `
    SELECT 
    r.version_number,
    r.published_at,
    ri.id as ReleaseItemId,
    ri.release_id,
    ri.type,
    ri.title,
    r.status,
    ri.published_text,
    ri.published_at as item_published_at
    FROM releases r
    LEFT JOIN release_items ri ON r.id = ri.release_id
    WHERE ri.is_published = 1
    ORDER BY r.created_at DESC, ri.created_at DESC
    `;

    const conDB = await rds.createConnectionwithDB("omningage", false);
    const results = await rds.getRecordFromRDS(conDB, sql, []);
    await rds.endConnection(conDB);
    const groupedData = groupByVersion(results);
    const finalResponse = { data: groupedData };
    await setDataToRedis("release_notes", JSON.stringify(finalResponse));
    return finalResponse;
  } catch (error) {
    console.error("Error fetching release items and updating cache:", error);
    throw error;
  }
}

function groupByVersion(results) {
  try {
    const grouped = {};

    results.forEach((item) => {
      if (!grouped[item.version_number]) {
        grouped[item.version_number] = {
          version_number: item.version_number,
          published_at: item.published_at,
          status: item.status,
          items: [],
        };
      }

      if (item.title) {
        grouped[item.version_number].items.push({
          ReleaseItemId: item.ReleaseItemId,
          release_id: item.release_id,
          type: item.type,
          title: item.title,
          published_text: item.published_text,
          published_at: item.item_published_at,
        });
      }
    });

    return Object.values(grouped);
  } catch (error) {
    console.error("Error in groupByVersion:", error);
    throw error;
  }
}

async function getDataFromRedis() {
  let client = null;
  try {
    console.log("Fetching data from cache");
    client = await rds.getCacheConnection(process.env.cacheURL);
    const key = "release_notes";
    let redisData = await client.get(key);
    await client.quit();

    if (redisData) {
      redisData = JSON.parse(redisData);
      console.log("redisData:", redisData);
    }
    return redisData;
  } catch (err) {
    console.log("Error occurred while getting values from redis:", err);
    if (client) await client.quit();
    return null;
  }
}

async function setDataToRedis(key, data) {
  let client = null;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    await client.set(key, data);
    await client.expire(key, 24 * 60 * 60);
    await client.quit();
  } catch (err) {
    console.log("Error occurred while setting values to redis:", err);
    if (client) await client.quit();
  }
}
