const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Events:", event);
  let UserId = event?.headers?.userid;
  // Get userName From Authorizor
  const UserName = event["requestContext"]["authorizer"]["userName"];
  // Fetch event body 
  event = JSON.parse(event.body);

  /////////////////////////////////////////////////////////////////////////////
  const Language = event["language"];
  const Email = event["email"];
  const Alias = event["alias"];
  const CallingSound = event["callingsound"];
  const EmailSound = event["emailsound"];
  const ChatSound = event["chatsound"];
  const ThemeSelected = event["themeselected"];
  const ProfilePic = event["profilepic"];

  const DesktopAlerts = event["DesktopAlerts"];
  const TranslationLanguage = event["TranslationLanguage"];
  const TranslationLanguageCode = event["TranslationLanguageCode"];
  const EmailSignature = event["EmailSignature"];
  const Country_Code = event["Country_Code"];
  const ReleaseNotesDate = event["ReleaseNotesDate"];
  const conDB = await rds.createConnectionwithDB(UserId, true);
  const timezone = await rds.getTimezone(conDB)
  const timeNow = await rds.formatTimezone(timezone, new Date());
  let response = rds.response;
  try {
    let result1 = await getUserSettingID(conDB, UserName);
    if (result1.length > 0) {
      console.log("UserID", result1);
      console.log("Country_Code_", Country_Code);
      UserId = result1[0].UserSettingsId;
      let field = [
        Language,
        Email,
        Alias,
        CallingSound,
        EmailSound,
        ChatSound,
        ThemeSelected,
        ProfilePic,
        TranslationLanguage,
        TranslationLanguageCode,
        EmailSignature,
        timeNow,
        Country_Code,
      ];
      response = await updateUserSettings(conDB, UserId, field, response, ReleaseNotesDate);
    }
    else {
      let result = await getUserId(conDB, UserName);
      if (result.length > 0) {
        UserId = result[0].UserId;
        let field = [
          UserId,
          UserId,
          Language,
          Email,
          Alias,
          CallingSound,
          EmailSound,
          ChatSound,
          ThemeSelected,
          DesktopAlerts,
          ProfilePic,
          TranslationLanguage,
          TranslationLanguageCode,
          EmailSignature,
          Country_Code,
        ];

        response = await addUserSettings(conDB, field, response);
      }
      else {
        response.statusCode = 404;
        response.body = JSON.stringify({
          message: "User not found",
        });
      }
    }
  }
  catch (error) {
    console.log({
      error,
    });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    console.log({
      response,
    });
    callback(null, response);
  }
  finally {
    await rds.endConnection(conDB);
    console.log("FINALLY RESPONSE", response);
    callback(null, response);
  }
};

async function getUserSettingID(conDB, UserName) {
  let CheckIfExistsSQLQuerry =
    "SELECT User_Setting.UserSettingsId from User_Setting INNER JOIN Users ON Users.UserId=User_Setting.UserId  WHERE Users.UserName=?";
  let result = await rds.getRecordFromRDS(conDB, CheckIfExistsSQLQuerry, [
    UserName,
  ]);
  return result;
}

async function getUserId(conDB, UserName) {
  let GetUserIDSQLQuery = "SELECT UserId FROM Users WHERE UserName=?";
  let result = await rds.getRecordFromRDS(conDB, GetUserIDSQLQuery, [UserName]);
  return result;
}

async function updateUserSettings(conDB, UserID, field, response, ReleaseNotesDate) {
  let UpdateSQLQuerry =
    "UPDATE  User_Setting SET Language=?, Email=?, Alias=?, CallingSound=?, EmailSound=?, ChatSound=?, ThemeSelected=?, ProfilePic=?, TranslationLanguage=?, TranslationLanguageCode=?, EmailSignature=?, UpdatedAt=?, Country_Code=?";

  if (ReleaseNotesDate) {
    UpdateSQLQuerry += ", ReleaseNotesDate=?";
    field.push(ReleaseNotesDate);
  }

  UpdateSQLQuerry += " WHERE UserId=?";
  field.push(UserID);
  await rds.getRecordFromRDS(conDB, UpdateSQLQuerry, field);
  response.statusCode = 200;
  response.body = JSON.stringify({
    message: "Updated successfully",
  });

  return response;
}

async function addUserSettings(conDB, field, response) {
  let InsertSQLQuerry = `INSERT INTO  User_Setting (
      UserSettingsId,
      UserId,
      Language,
      Email,
      Alias,
      CallingSound,
      EmailSound,
      ChatSound,
      ThemeSelected,
      DesktopAlerts,
      ProfilePic,
      TranslationLanguage,
      TranslationLanguageCode,
      EmailSignature,
      Country_Code)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  await rds.getRecordFromRDS(conDB, InsertSQLQuerry, field);
  response.statusCode = 200;
  response.body = JSON.stringify({
    message: "Insert successfully",
  });

  return response;
}
