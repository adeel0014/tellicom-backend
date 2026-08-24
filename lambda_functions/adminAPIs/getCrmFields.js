const rds = require("rds");
const CryptoJS = require("rds/node_modules/crypto-js");


exports.handler = async (event, context, callback) => {
    const UserId = event.headers.userid || event.headers.Userid;
    let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    let CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);
    console.log('queryStringPermater: ', event.queryStringParameters);
    let response = rds.response;

    let Response = [];
    let conDB = await rds.createConnectionwithDB(UserId, true);
    try {
        let queryForCrmFields = `SELECT * FROM CRM_Schema WHERE CustomerId = ?`;
        console.log({ queryForCrmFields });
        let queryResult = await rds.getRecordFromRDS(conDB, queryForCrmFields, CustomerId);

        if (queryResult.length > 0) {
            for (const item of queryResult) {
                Response.push({
                    id: item.id,
                    name: item.Name,
                    displayName: item.DisplayName || item.Name,
                    dataType: item.DataType,
                    dropdownOptions: item.DropdownOptions ? JSON.parse(item.DropdownOptions) : null,
                    description: item.Description,
                    defaultValue: item.DefaultValue,
                    enableDisableBit: item.EnableDisable,
                });

            }
            response.statusCode = 200;
            response.body = JSON.stringify(Response);
        }

        else {
            response.statusCode = 200;
            response.body = JSON.stringify({ message: "Data is not retrieved", Response });
        }
    }
    catch (error) {
        console.log("Error in getting CRM fields:", {error, userId: event.headers?.userid || null});
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
    finally {
        await rds.endConnection(conDB);
        callback(null, response);
    }


};
