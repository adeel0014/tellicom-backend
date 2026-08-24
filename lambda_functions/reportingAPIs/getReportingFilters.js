const rds = require("rds");

exports.handler = async (event, context, callback) => {

  console.log("E", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let source = event.headers.source;
  console.log("source: ",source);
  /////////////////////////////////////////////////////////////////////////////
  event = event.body;
  let filter = event["filter"];
  let conDB = await rds.createConnectionwithDB(UserId, true, source);
  
  let Response = {};

  let selectUsers = `Select UserId, UserName, sp.SecurityProfileName
from Users
LEFT OUTER JOIN Security_Profile sp
ON sp.SecurityProfileId = Users.SecurityProfileIds`
  let selectQueues = `Select QueueId, QueueName from Queue_Detail where QueueName != 'null'`
  let selectWrapups = `Select WrapupId, Name from Wrapup_Codes where IsDeleted = 0`
  let selectTags = `Select TagId, Name from Tag Where IsDeleted = 0`
  let selectChannels = `Select distinct Channel from Reporting_Call_Detail where Channel != 'Channel' and Channel != 'CHAT'`
  let selectOrganizations = `Select Id, Name from Organization`
  try {
    for (const filterItem of filter) {
      if (filterItem == 'users') {
        let users = await rds.getRecordFromRDS(conDB, selectUsers, [filter])
        console.log({ users });
        Response.users = users;
      }
      if (filterItem == 'queues') {
        let queues = await rds.getRecordFromRDS(conDB, selectQueues, [filter])
        console.log({ queues });
        Response.queues = queues;
      }
      if (filterItem == 'wrapups') {
        let wrapups = await rds.getRecordFromRDS(conDB, selectWrapups, [filter])
        console.log({ wrapups });
        Response.wrapups = wrapups;
      }
      if (filterItem == 'tags') {
        let tags = await rds.getRecordFromRDS(conDB, selectTags, [filter])
        console.log({ tags });
        Response.tags = tags
      }
      if (filterItem == 'channels') {
        let channels = await rds.getRecordFromRDS(conDB, selectChannels, [filter])
        console.log({ channels });
        // Response.channels = channels.map(channel => channel.Channel)
        Response.channels = channels
      }
      if (filterItem == 'organizations') {
        let organizations = await rds.getRecordFromRDS(conDB, selectOrganizations, [filter])
        console.log({ organizations });
        Response.organizations = organizations
      }
    }
  }
  catch (err) {
    context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal server error",
        Id: null,
        body: err,
      })
    );
  }

  finally {
    console.log("Ending Connection Now", conDB.threadId);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");
    callback(null, {
      status: 200,
      body: Response
    });
  }
};
