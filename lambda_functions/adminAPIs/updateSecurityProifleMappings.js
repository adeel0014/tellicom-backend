const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log("EVENTS===", event);

    const UserId = event.headers.userid || event.headers.Userid;
    let resp = rds.response;

    let data = JSON.parse(event.body);

    /////////////////////////////////////////////////////////////////////////////
    let SecurityProfileId = data.SecurityProfileId;
    let OmningageRole = data.OmningageRole;


    try {

        let conDB = await rds.createConnectionwithDB(UserId, true);


        if (!OmningageRole || !SecurityProfileId) {
            return 'Role and SecurityProfileId is required '
        }

        let sql = `Update SecurityProfileMappings SET  OmningageRole = ? where SecurityProfileId = ? `

        let profile = await rds.getRecordFromRDS(conDB, sql, [OmningageRole, SecurityProfileId]);
        await rds.endConnection(conDB);

        if (profile && profile.affectedRows > 0) {
            resp.statusCode = 200;
            resp.body = JSON.stringify(profile);
            callback(null, resp);
        }
        else
        {
            resp.statusCode = 204;
            resp.body = JSON.stringify("no record found for update");
            callback(null, resp);
        }

    } catch (error) {
        console.log({ error });
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify(error);
        callback(null, resp);
    }

}
