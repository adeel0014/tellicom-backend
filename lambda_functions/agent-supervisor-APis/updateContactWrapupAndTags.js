const rds = require("rds");

exports.handler = async(event, context, callback) => {
  const UserId = event.headers.userid || event.headers.Userid;

  event = event.body;
  
  console.log("Events:", event);
  let ContactId = event["ContactId"];
  let WrapupsId = event["WrapupsId"];
  let TagsId = event["TagsId"];
  let UpdatedBy = event["UpdatedBy"];
  
  console.log("TagsID", TagsId.toString());
  let Response = {};
  let conDB = await rds.createConnectionwithDB(UserId,true);
  try {
    // Begin transaction
    await conDB.promise().beginTransaction();

    await insertContactWrapup(conDB, ContactId, WrapupsId, UpdatedBy);
    await insertContactTag(conDB, ContactId, TagsId, UpdatedBy);
    
    // Commit transaction
    await conDB.promise().commit();
    
    Response = {
      ContactId: ContactId,
      WrapupsId: WrapupsId,
      TagsId: TagsId,
      UpdatedBy: UpdatedBy,
      message: "Wrapup has been updated successfully",
    };
  }
  catch (err) {
    await conDB.promise().rollback();
    context.done(null, {
      status: 501,
      message: "Internal Server Error!",
      Body: err,
    });
  }
  finally {
    console.log("Ending SECOND Conntion Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, {
      status:200,
      body:Response
    });
  }
};


// Function to insert data into Contact_Wrapup table
async function insertContactWrapup(connection, contactId, wrapupIds, userName) {
  try {
    console.log(' === UPDATING WRAPUPS === ');
    
    // Delete existing records
    await rds.getRecordFromRDS(connection, 'DELETE FROM Contact_Wrapup WHERE ContactId = ?', [contactId]);

    // Insert new records
    if (wrapupIds.length > 0) {

      const insertQuery =
        'INSERT INTO Contact_Wrapup (WrapupId, ContactId, UpdatedBy, UpdatedDate) VALUES (?, ?, ?, NOW())';

      for (const wrapupId of wrapupIds) {
        const response = await rds.getRecordFromRDS(connection, insertQuery, [wrapupId, contactId, userName]);
        console.log({response});
      }
    }
  } catch (error) {
    console.log('error insertContactWrapup : ', error);
    throw error;
  }
}

// Function to insert data into Contact_Tag table
async function insertContactTag(connection, contactId, tagIds, userName) {
  try {
    console.log(' === UPDATING TAGS === ');
    
    // Delete existing records
    await rds.getRecordFromRDS(connection,'DELETE FROM Contact_Tag WHERE ContactId = ?', [contactId]);

    // Insert new records
    if (tagIds.length > 0) {

      const insertQuery =
        'INSERT INTO Contact_Tag (TagId, ContactId, UpdatedBy, UpdatedDate) VALUES (?, ?, ?, NOW())';

      for (const tagId of tagIds) {
        const response = await rds.getRecordFromRDS(connection, insertQuery, [tagId, contactId, userName]);
        console.log({response});
      }
    }
  } catch (error) {
    console.log('error insertContactTag : ',error);
    throw error;
  }
}

