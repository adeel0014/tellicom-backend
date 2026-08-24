const rds = require("rds");

exports.handler = async (event, context, callback) => {
    context.callbackWaitsForEmptyEventLoop = false;
    console.log("EVENTS", event);

    const UserId = event.headers.userid || event.headers.Userid;

    let conDB = await rds.createConnectionwithDB(UserId, true);
    let response = rds.response;
    let agentId = event.requestContext.authorizer.agentId;
    let ifExists = `Select SecurityProfileIds from Users Where UserId = ? AND isDeleted = 0`;
    let user = await rds.getRecordFromRDS(conDB, ifExists, [agentId]);
    console.log({ user });
    if (user.length > 0) {
        await getProfile(user[0], response, conDB, callback)
    }
    else {
        response.statusCode = 404;
        response.body = JSON.stringify({ message: 'user name does not exist' });
        callback(null, response);
    }

};
async function getProfile(user, response, conDB, callback) {
    try {

        // console.log('result ids :',user['SecurityProfileIds'])
        const profileIdsArray = user.SecurityProfileIds.split(',');
        const quotedProfileIds = profileIdsArray.map(id => `'${id}'`);
        const formattedString = quotedProfileIds.join(', ');

        // setting default response. 
        response.body = JSON.stringify(['Agent']);
        response.statusCode = 200;


        let ifExists = `SELECT OmningageRole FROM SecurityProfileMappings WHERE SecurityProfileId IN (${formattedString})`;

        let profile = await rds.getRecordFromRDS(conDB, ifExists);
        if (profile) {
            console.log({ profile });
            let profilenames = profile.map((r) => { return r.OmningageRole });
            if (profilenames.includes('Supervisor')) {
                response.body = JSON.stringify(['CallCenterManager']);
                response.statusCode = 200;
            }

        }

    }

    catch (error) {
        console.log({
            error
        });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        console.log({
            response
        });
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }
}
