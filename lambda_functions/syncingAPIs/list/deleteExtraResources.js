const rds = require("rds");

exports.deleteExtraResources = async (params, tableName, primaryKey, connectIds, isSoftDelete = true) => {
  try {
    const { dbConnection } = params;
    let idsQuery;
    if (isSoftDelete) {
      idsQuery = `SELECT DISTINCT ${primaryKey} FROM ${tableName} WHERE isDeleted = ${false};`;
    } else {
      idsQuery = `SELECT DISTINCT ${primaryKey} FROM ${tableName};`;
    }

    const result = await rds.getRecordFromRDS(dbConnection, idsQuery);
    let deletedResources = 0;
    if (result?.length) {
      const dbIds = result.map(obj => obj[primaryKey]);
      if (dbIds.length) {
        // Find extra resources in the database
        const extraIds = dbIds.filter(id => !connectIds.includes(id))
          .map(id => `'${id}'`)
          .join(",");
        if (extraIds) {

          let sqlQuery;
          if (isSoftDelete) {
            // Update isDeleted flag for extra resources
            sqlQuery = `UPDATE ${tableName} SET isDeleted = true WHERE ${primaryKey} IN (${extraIds})`;
          } else {
            // Hard delete
            sqlQuery = `DELETE FROM ${tableName} WHERE ${primaryKey} IN (${extraIds})`;
          }
          await rds.getRecordFromRDS(dbConnection, sqlQuery);
          deletedResources = extraIds.split(",").length;
          console.log(`Soft deleted ${tableName} in DB. Total: `, extraIds.split(",").length);
        }
      }
    }
    return { success: true, deletedResources };
  } catch (exc) {
    console.log(`Exception while updating isDeleted flag for extra resources in DB table: ${tableName}. Exc`, exc);
    return false;
  }
};