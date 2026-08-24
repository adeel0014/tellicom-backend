const rds = require("rds");
exports.handler = async (event,context,callback) => {
    let resp = rds.response;
    const UserId = event.headers.userid || event.headers.Userid;
    let body = JSON.parse(event.body);
    console.log("BODY: ", body);
    let conDB = await rds.createConnectionwithDB(UserId,true);
    let emailDraftQuery = `SELECT DraftId FROM Email_Draft`
    let emailDraftQueryResult = await rds.getRecordFromRDS(conDB, emailDraftQuery);
    await rds.endConnection(conDB)
    console.log("email draft query: ", emailDraftQueryResult)
    let draftId = body["draftId"]
    console.log("DRAFT ID:", draftId)
  
    const checkEmailDraftId = emailDraftQueryResult.filter(item => item.DraftId == draftId);    
    if (checkEmailDraftId.length>0){
        resp =  await deleteEmailDraftRecord(resp, UserId, draftId);
    }
    else {
        resp.statusCode = 404;
        resp.body = JSON.stringify({ message: "Draft ID not found" });
        callback(null, resp);
    }
    

    

    callback(null, resp);
}
async function deleteEmailDraftRecord(resp, UserId, draftId)
{
    let conDB = await rds.createConnectionwithDB(UserId,true);
    try{
        let emailDraftQuery = `DELETE FROM Email_Draft where DraftId=? `
        await rds.getRecordFromRDS(conDB, emailDraftQuery, [draftId]);
        await rds.endConnection(conDB)
        resp.statusCode = 200;
        resp.body = JSON.stringify({message: "Record successfully deleted"});
    }
    catch (error) {
        await rds.endConnection(conDB)
        console.log({ error });
        resp.statusCode = error.statusCode ? error.statusCode : 500;
        resp.body = JSON.stringify(error);
    }
    return resp
}