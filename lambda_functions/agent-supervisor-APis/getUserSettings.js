const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;

  let UserName = event.queryStringParameters.username;
  let Response = {};
  let conDB = await rds.createConnectionwithDB(UserId, true);
  let response = rds.response;

  let sql = `select User_Setting.UserSettingsId, User_Setting.UserId, User_Setting.Language, User_Setting.Email, User_Setting.Alias, User_Setting.CallingSound, User_Setting.EmailSound, User_Setting.ChatSound, User_Setting.ThemeSelected, User_Setting.ProfilePic, User_Setting.UpdatedAt, User_Setting.FirstLogin, User_Setting.TranslationLanguage, User_Setting.TranslationLanguageCode, User_Setting.EmailSignature, User_Setting.Country_Code, User_Setting.FeedbackSubmitted, User_Setting.ExpectedFeedbackDate, User_Setting.ShowFeedback, User_Setting.ReleaseNotesDate
              from User_Setting
              INNER JOIN Users ON Users.UserId=User_Setting.UserID  WHERE Users.UserName=?`;
  let field = [UserName];
  try {
    let result = await rds.getRecordFromRDS(conDB, sql, field);
    if (result.length > 0) {
      let item = result[0];
      Response = {
        status: 200,
        message: "success",
        UserId: item.UserId,
        UserName: UserName,
        Language: item.Language,
        Email: item.Email,
        Alias: item.Alias,
        CallingSound: item.CallingSound,
        EmailSound: item.EmailSound,
        ChatSound: item.ChatSound,
        Theme: item.ThemeSelected,
        Avatar: item.ProfilePic,
        UpdatedAt: item.UpdatedAt,
        FirstLogin: item.FirstLogin,
        TranslationLanguage: item.TranslationLanguage,
        TranslationLanguageCode: item.TranslationLanguageCode,
        EmailSignature: item.EmailSignature,
        Country_Code: item.Country_Code,
        FeedbackSubmitted: item.FeedbackSubmitted,
        ExpectedFeedbackDate: item.ExpectedFeedbackDate,
        ShowFeedback: item.ShowFeedback,
        ReleaseNotesDate: item.ReleaseNotesDate
      };
      response.statusCode = 200;
      response.body = JSON.stringify(Response);
    } else {
      response.statusCode = 404;
      response.body = JSON.stringify({ message: "User not found" });
    }
  } catch (error) {
    console.log({
      error,
    });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    console.log({
      response,
    });
    callback(null, response);
  } finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
