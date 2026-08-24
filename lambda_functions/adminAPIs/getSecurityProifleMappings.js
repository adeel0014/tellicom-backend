
const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log("EVENTS===", event);

    const UserId = event.headers.userid || event.headers.Userid;
    let resp = rds.response;


    try {

        let conDB = await rds.createConnectionwithDB(UserId, true);
        let sql = `SELECT
        SP.SecurityProfileId AS SecurityProfileId,
        SP.SecurityProfileName AS SecurityProfileName,
        SPM.OmningageRole AS OmningageRole
    FROM
        Security_Profile SP
    LEFT JOIN
        SecurityProfileMappings SPM ON SP.SecurityProfileId = SPM.SecurityProfileId
    WHERE
        SP.isDeleted <> 1 OR SP.isDeleted IS NULL;`

        let users = await rds.getRecordFromRDS(conDB, sql);
        await rds.endConnection(conDB);


        console.log({ users })

        // return users;
        resp.statusCode = 200;
        resp.body = JSON.stringify(users);
        callback(null, resp)

    } catch (error) {
        console.log({ error });
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify(error);
        callback(null, resp);
    }
}