const rds = require("rds");

exports.handler = async (event, context, callback) => {
    console.log("Event = ", event);

    const userId = event.headers.userid || event.headers.Userid;
    let Contacts = [];
    let response = rds.response;

    let conDB = await rds.createConnectionwithDB(userId, true);
    let sql = `select o.Name, o.Id, os.FromNumber from Organization o
LEFT OUTER JOIN Organization_SMS os ON os.OrgId = o.Id
where os.FromNumber is not null`;

    console.log("Query : ", sql);


    try {
        let result = await rds.getRecordFromRDS(conDB, sql);
        console.log({ result });

        if (result.length > 0) {
            for (const item of result)
                Contacts.push({
                    "Name": item.Name,
                    "Number": item.FromNumber,
                    "Id": item.Id
                });
        }
        response.statusCode = 200;
        response.body = JSON.stringify(Contacts);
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
        rds.endConnection(conDB);
        callback(null, response);
    }
};
