const { ConnectClient, DescribeUserHierarchyGroupCommand } = require("@aws-sdk/client-connect");
const rds = require("rds");
const connectClient = new ConnectClient();
let conDB;
let dbCred;
exports.handler = async (event) => {
  try {
    if (event.Records?.length) {
      for (let record of event.Records) {
        const parsedRecord = typeof record.body === "string" ? JSON.parse(record.body) : record.body;
        await processHierarchyGroupEvent(parsedRecord);
      }
    }
  } catch (error) {
    console.log("Error While Syncing Agent Hierarchy Group:", { error, event });
    throw error;
  }
};

// Process hierarchy group events
const processHierarchyGroupEvent = async (record) => {
  try {
    const { HierarchyGroupId } = record.data;
    if (record.action === 'CreateUserHierarchyGroup') {
      await processAndCreateHierarchyGroup(record);
    } else if (record.action === 'UpdateUserHierarchyGroupName') {
      await updateHierarchyGroup(record.data.Name, HierarchyGroupId);
    } else if (record.action === 'DeleteUserHierarchyGroup') {
      await deleteHierarchyGroup(HierarchyGroupId);
    }
  } catch (error) {
    console.log("Error processing Hierarchy Group event:", { error, record });
    throw error;
  }
};

// process and Create hierarchy group function
const processAndCreateHierarchyGroup = async (record) => {
  try {
    const { HierarchyGroupId } = record.data;
    const params = {
      HierarchyGroupId: HierarchyGroupId,
      InstanceId: process.env.instanceId,
    };
    const command = new DescribeUserHierarchyGroupCommand(params);
    const hierarchyResponse = await connectClient.send(command);

    const hierarchyDetails = hierarchyResponse?.HierarchyGroup;
    const hierarchyId = hierarchyDetails?.Id;
    const name = hierarchyDetails?.Name;
    const lastModifiedTime = hierarchyDetails?.LastModifiedTime;
    const level = hierarchyDetails?.LevelId || 0;
    let parentId = hierarchyId || null;
    const hierarchyIds = [];

    if (hierarchyDetails.HierarchyPath.LevelOne) {
      hierarchyIds.push(hierarchyDetails.HierarchyPath.LevelOne.Id);
    }
    if (hierarchyDetails.HierarchyPath.LevelTwo) {
      parentId = hierarchyDetails.HierarchyPath.LevelOne.Id;
      hierarchyIds.push(hierarchyDetails.HierarchyPath.LevelTwo.Id);
    }
    if (hierarchyDetails.HierarchyPath.LevelThree) {
      parentId = hierarchyDetails.HierarchyPath.LevelTwo.Id;
      hierarchyIds.push(hierarchyDetails.HierarchyPath.LevelThree.Id);
    }
    if (hierarchyDetails.HierarchyPath.LevelFour) {
      parentId = hierarchyDetails.HierarchyPath.LevelThree.Id;
      hierarchyIds.push(hierarchyDetails.HierarchyPath.LevelFour.Id);
    }
    if (hierarchyDetails.HierarchyPath.LevelFive) {
      parentId = hierarchyDetails.HierarchyPath.LevelFour.Id;
      hierarchyIds.push(hierarchyDetails.HierarchyPath.LevelFive.Id);
    }

    await insertHierarchyGroup(name, level, parentId, hierarchyIds, hierarchyId, lastModifiedTime);
  } catch (error) {
    console.log("Error processing hierarchy record: ", error);
    throw error;
  }
};

// Insert Hierarchy Group in DB
const insertHierarchyGroup = async(name, level, parentId, hierarchyIds, hierarchyId, lastModifiedTime) => {
  try {
    const query = `INSERT INTO Hierarchy_Group (HierarchyId, ParentGroupId, Name, LayerNo, LastModifiedTime) 
      VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
      ParentGroupId = VALUES(ParentGroupId),
      Name = VALUES(Name),
      LayerNo = VALUES(LayerNo),
      LastModifiedTime = VALUES(LastModifiedTime);`;

    const deleteQuery = "DELETE FROM Hierarchy_Path WHERE HierarchyId = ?";
    const hierarchyPathQuery = "INSERT INTO Hierarchy_Path (HierarchyId, ParentId) VALUES (?, ?)";

    dbCred = await rds.getSecret(process.env.secretName);
    conDB = await rds.createConnectionwithDB(JSON.parse(dbCred));
    await conDB.promise().beginTransaction();

    await rds.getRecordFromRDS(conDB, query, [hierarchyId, parentId, name, level, lastModifiedTime]);

    await rds.getRecordFromRDS(conDB, deleteQuery, [hierarchyId]);

    for (const id of hierarchyIds) {
      await rds.getRecordFromRDS(conDB, hierarchyPathQuery, [hierarchyId, id]);
    }

    await conDB.promise().commit();
    await rds.endConnection(conDB);
  } catch (error) {
    console.log("Error in hierarchy queries: ", error);
    await conDB.promise().rollback();
    if (conDB) {
      await rds.endConnection(conDB);
    }
    throw error;
  }
};

// Update hierarchy group name
const updateHierarchyGroup = async (name, hierarchyId) => {
  try {
    const query = `UPDATE Hierarchy_Group SET Name = ? WHERE HierarchyId = ?`;

    dbCred = await rds.getSecret(process.env.secretName);
    conDB = await rds.createConnectionwithDB(JSON.parse(dbCred));
    await rds.getRecordFromRDS(conDB, query, [name, hierarchyId]);
    await rds.endConnection(conDB);
  } catch (error) {
    console.log("Error while updating hierarchy group name:", { error, name, hierarchyId });
    if (conDB) {
      await rds.endConnection(conDB);
    }
    throw error;
  }
};

// Delete hierarchy Group
const deleteHierarchyGroup = async (hierarchyId) => {
  try {
    const query = `UPDATE Hierarchy_Group SET isDeleted =1 WHERE HierarchyId = ?`;

    const deleteQuery = "DELETE FROM Hierarchy_Path WHERE HierarchyId = ? ";

    dbCred = await rds.getSecret(process.env.secretName);
    conDB = await rds.createConnectionwithDB(JSON.parse(dbCred));
    await conDB.promise().beginTransaction();

    await rds.getRecordFromRDS(conDB, query, [hierarchyId]);

    await rds.getRecordFromRDS(conDB, deleteQuery, [hierarchyId]);
    await conDB.promise().commit();
    await rds.endConnection(conDB);
  } catch (error) {
    console.log("Error while deleting hierarchy group:", { error, hierarchyId });
    await conDB.promise().rollback();
    if (conDB) {
      await rds.endConnection(conDB);
    }
    throw error;
  }
};
