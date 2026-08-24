const { ConnectClient, DescribeUserCommand, ListUsersCommand, DescribeUserHierarchyGroupCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require("rds");
const sts = new STSClient();

async function syncuser(connectInstanceId, connect, userName, userDB, response, callback) {
    let conDB = await rds.createConnectionwithDB(userDB, true);
    let userId;
    let params;
    try {
        params = {
            InstanceId: connectInstanceId,
        };
        const listCmd = new ListUsersCommand(params);
        let usersListResult = await connect.send(listCmd);
        usersListResult.UserSummaryList.forEach(user => {
            if (user.Username === userName) {
                console.log({
                    user
                });
                userId = user.Id;
            }
        });
        params = {
            InstanceId: connectInstanceId,
            UserId: userId
        };
        const command = new DescribeUserCommand(params);
        let userDetailsResult = await connect.send(command);
        console.log({ IdentityInfo: userDetailsResult.User.IdentityInfo })
        console.log({ userDetailsResult })
        let sgID = [];
        for (let i = 0; i < userDetailsResult.User.SecurityProfileIds.length; i++) {
            sgID.push(userDetailsResult.User.SecurityProfileIds[i]);
        }
        console.log({ sgID })
        let sgIdsString = sgID.toString()
        let sqlQuerry = `INSERT IGNORE INTO Users(UserId,FirstName,LastName,UserName,Version,RoutingProfileId,UserHierarchyGroupId,SecurityProfileIds)
            VALUES('${userDetailsResult.User.Id}','${userDetailsResult.User.IdentityInfo.FirstName}',
            '${userDetailsResult.User.IdentityInfo.LastName}','${userDetailsResult.User.Username}','0000-00-00 00:00:00',
            '${userDetailsResult.User.RoutingProfileId}','${userDetailsResult.User.HierarchyGroupId}','${sgIdsString}')`;

        await rds.getRecordFromRDS(conDB, sqlQuerry);
        let UserSettingsSql = `INSERT IGNORE INTO User_Setting(UserSettingsId, UserId, Language, Email, Alias, CallingSound, EmailSound, ChatSound, ThemeSelected, DesktopAlerts, ProfilePic, FirstLogin, UpdatedAt, TranslationLanguage, TranslationLanguageCode)
                    VALUES ('${userDetailsResult.User.Id}', '${userDetailsResult.User.Id}', 'en', null, '${userDetailsResult.User.IdentityInfo.FirstName}', 'default.wav', 'default.wav', 'default.wav', 'Light', null, null, null, null, 'English', 'en')`;
        await rds.getRecordFromRDS(conDB, UserSettingsSql);
        if (userDetailsResult.User.HierarchyGroupId != null) {
            params = {
                InstanceId: connectInstanceId,
                HierarchyGroupId: userDetailsResult.User.HierarchyGroupId,
            };
            const command = new DescribeUserHierarchyGroupCommand(params);
            let userHierarchyResult = await connect.send(command);
            let l1 = userHierarchyResult.HierarchyGroup.HierarchyPath.LevelOne;
            let l2 = userHierarchyResult.HierarchyGroup.HierarchyPath.LevelTwo;
            let l3 = userHierarchyResult.HierarchyGroup.HierarchyPath.LevelThree;
            let l4 = userHierarchyResult.HierarchyGroup.HierarchyPath.LevelFour;
            let l5 = userHierarchyResult.HierarchyGroup.HierarchyPath.LevelFive;
            l1 = (l1 == undefined) ? null : l1.Name;
            l2 = (l2 == undefined) ? null : l2.Name;
            l3 = (l3 == undefined) ? null : l3.Name;
            l4 = (l4 == undefined) ? null : l4.Name;
            l5 = (l5 == undefined) ? null : l5.Name;
            let insertHierarchies = `INSERT IGNORE INTO User_Hierarchy(UserId, Layer1, Layer2, Layer3, Layer4, Layer5, HierarchyId)
                VALUES('${userDetailsResult.User.Id}','${l1}','${l2}','${l3}','${l4}','${l5}','${userHierarchyResult.HierarchyGroup.Id}')`;
            await rds.getRecordFromRDS(conDB, insertHierarchies);
        }
        let hierarchy = `call UpdateHeirarchy()`;
        await rds.getRecordFromRDS(conDB, hierarchy);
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
    }
}
exports.handler = async (event, context, callback) => {
    try {

        console.log({ event })
        let connect;
        let con = await rds.createConnectionwithDB('omningage', false);
        const sql = `SELECT CrossAccountRole,Region from OmniCustomerDetails where AWSConnectNo = ?`;
        console.log({
            sql
        });

        const result = await rds.getRecordFromRDS(con, sql, [event.instanceid]);
        await rds.endConnection(con);
        console.log({
            result
        });
        let Region = result[0].Region;
        let Role = result[0].CrossAccountRole;

        if (Role) {
            let stsParams = {
                RoleArn: Role,
                DurationSeconds: 3600,
                RoleSessionName: "cross-account-lambda-session" // any string
            };
            const stsCommand = new AssumeRoleCommand(stsParams);
            const stsResults = await sts.send(stsCommand);
            connect = new ConnectClient({
                region: Region,
                credentials: {
                    accessKeyId: stsResults.Credentials.AccessKeyId,
                    secretAccessKey: stsResults.Credentials.SecretAccessKey,
                    sessionToken: stsResults.Credentials.SessionToken
                }
            });
        }
        else {
            connect = new ConnectClient();
        }
        let response = rds.response;
        await syncuser(event.instanceid, connect, event.userName, event.userid, response, callback);
    }
    catch (error) {
        let response = rds.response;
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
}
