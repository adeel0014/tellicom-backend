const { ConnectClient, 
    AssociateInstanceStorageConfigCommand, 
    DisassociateInstanceStorageConfigCommand } = require("@aws-sdk/client-connect");
const { STSClient, AssumeRoleCommand } = require("@aws-sdk/client-sts");
const rds = require("rds");
let CryptoJS = require("rds/node_modules/crypto-js");
const stsClient = new STSClient();


exports.handler = async (event, context, callback) => {
    console.log(event);
    const UserId = event.headers.userid || event.headers.Userid;
    event = event.body;
    let conDB = await rds.createConnectionwithDB(UserId, true);
    let APIReload = event["APIReload"];
    let SpeakerMicTestingOnlogin = event["SpeakerMicTestingOnlogin"];
    let InactivityUser = event["InactivityUser"];
    let InactivityTimeoutUser = event["InactivityTimeoutUser"];
    let InactivitySupervisor = event["InactivitySupervisor"];
    let InactivityTimeoutSupervisor = event["InactivityTimeoutSupervisor"];
    let RegionforChat = event["RegionforChat"];
    let ChangeStateonMissedCall =
        event["ChangeStateonMissedCall"].ChangeStateonMissedCall;
    let ChangeStateDelayOnMissedCall =
        event["ChangeStateonMissedCall"].ChangeStateDelayOnMissedCall;
    let StateNameAfterMissed =
        event["ChangeStateonMissedCall"].StateNameAfterMissed;
    let AvailableStatesAfterMissed = event["AvailableStatesAfterMissed"];
    let MultiWrapup = event["MultiWrapup"];
    let MultiTag = event["MultiTag"];
    let SLAVoice = event["SLAVoice"];
    let SLANonVoice = event["SLANonVoice"];
    let CCPURL = event["CCPURL"];
    let FcrHour = event["FcrHour"];
    let FcrWrapup = event["FcrWrapup"];
    let MinimumCallHandled = event['MinimumCallHandled'];
    let NumberOfDays = event['NumberOfDays'];
    let MinumumCallTime = event['MinumumCallTime'];
    let FromNumber = event['FromNumber'];
    let ApiKey = event['ApiKey'];
    let Id = event["Id"];
    let EnableVideoCall = event['VideoCalling'];
    let EnableCallRecording = event['CallRecording'];
    let UpdateWrapupTag = event['WrapupTagPostContact'];
    let UpdateWrapupTagIE = event['WrapupTagIE'];
    let UpdateWrapupTagRecentAct = event['WrapupTagRA'];
    let EnableChatTranslate = event['EnableChatTranslate'];
    let EnableRecentActivitiesAgent = event['EnableRecentActivitiesAgent'];
    let EnableRecentActivitiesSupervisor = event['EnableRecentActivitiesSupervisor'];
    let SentimentScoreAgent = event['SentimentScoreAgent'];
    let SentimentScoreSupervisor = event['SentimentScoreSupervisor'];
    let AgentRecordValue = event['AgentRecordValue'];
    let SupervisorRecordValue = event['SupervisorRecordValue'];
    let DownloadRecording = event['DownloadRecording'];
    let SupervisorDeleteRecording = event['SupervisorDeleteRecording'];
    let SupervisorDeleteChatTranscript = event['SupervisorDeleteChatTranscript'];
    let SupervisorDeleteEmailTranscript = event['SupervisorDeleteEmailTranscript'];
    let AgentToAgentChat = event['AgentToAgentChat'];
    let AgentFeedback = event['AgentFeedback'];
    let ChatRedactionEnabled = event['ChatRedactionEnabled'];
    let AzureADAccessLink = event["AzureADAccessLink"];
    let SMS = event["SMS"];
    let ShowOrgList = event["ShowOrgList"];
    let EnablePlaybackRecentActivties = event["EnablePlaybackRecentActivties"];
    let EnablePlaybackInteractionHistory = event["EnablePlaybackInteractionHistory"];
    let EnableSequenceShift = event["EnableSequenceShift"];
    let PayshieldQuickConnect = event["PayshieldQuickConnect"];
    let IframHostNameForPayshield = event["IframHostNameForPayshield"];
    let PayshieldToken = event["PayshieldToken"];
    let TaskContactFlowId = event["TaskContactFlowId"];
    let GlobalUserName = event["GlobalUserName"];
    let CRM_Lite = event["CRM_Lite"];
    let Timezone = event["Timezone"];
    let Ringer = event["Ringer"];
    const DateFormat = event['DateFormat'];
    let EnableInternalCalling = event["EnableInternalCalling"];
    const EnableRealtimeSentiment = event["RealtimeSentiment"];
    let TaskManagement = event["TaskManagement"] ? 1 : 0
    const EnableAgentTranscriptInteractionHistory = event["AgentTranscriptInteractionHistory"];
    const EnableAgentTranscriptRecentActivity = event["AgentTranscriptRecentActivity"];
    const EnableSupervisorTranscriptInteractionExplorer = event["SupervisorTranscriptInteractionExplorer"];
    const EnableSupervisorTranscriptInteractionHistory = event["SupervisorTranscriptInteractionHistory"];
    const EnableSupervisorTranscriptRecentActivity = event["SupervisorTranscriptRecentActivity"];

    let { resultOfCrossAccountQuery, client } = await getCrossAccount(UserId);
    await handlingRealtimeSentiment(resultOfCrossAccountQuery, client, conDB, Id, EnableRealtimeSentiment);

    let sql = `UPDATE Application_Configurations SET APIReload=?, SpeakerMicTestingOnlogin=?, InactivityUser=?, InactivityTimeoutUser=?,
              InactivitySupervisor=?, InactivityTimeoutSupervisor=?, RegionforChat=?, ChangeStateonMissedCall=?, ChangeStateDelayOnMissedCall=?,
              StateNameAfterMissed=?, AvailableStatesAfterMissed=?, MultiWrapup=?, MultiTag=?, SLAVoice=?, SLANonVoice=?, CCPURL=?, FcrHour=?, FcrWrapup=?,WhatsappFromNumber=?,
              WhatsappApiKey=?, MinimumCallHandled=?, NumberOfDays=?, MinumumCallTime=?, EnableVideoCalling=?, EnableCallRecording=?, UpdateWrapupTag=?, UpdateWrapupTagIE=?, 
              UpdateWrapupTagRecentAct=?,EnableChatTranslate=?, EnableRecentActivitiesAgent=?, EnableRecentActivitiesSupervisor=?,
              SentimentScoreAgent=?, SentimentScoreSupervisor=?, AgentRecordValue=?,SupervisorRecordValue=?,DownloadRecording=?,SupervisorDeleteRecording=?,
              SupervisorDeleteChatTranscript=?, SupervisorDeleteEmailTranscript=?, AgentToAgentChat=?, AgentFeedback=?, ChatRedactionEnabled=?, SMS=?, AzureADAccessLink=?, ShowOrgList=?, EnablePlaybackInteractionHistory=?,
              EnablePlaybackRecentActivties=?,TaskContactFlowId=?,EnableSequenceShift=?, PayshieldQuickConnect=?, IframHostNameForPayshield=?, PayshieldToken=?, GlobalUserName=?, CRM_Lite=?, Timezone=?, DateFormat=?,
              EnableInternalCalling=?,Ringer=?,EnableTaskManagement=?,AgentTranscriptInteractionHistory=?,AgentTranscriptRecentActivity=?,SupervisorTranscriptInteractionExplorer=?,SupervisorTranscriptInteractionHistory=?,SupervisorTranscriptRecentActivity=?   WHERE Id=?`;
    let field = [
        APIReload,
        SpeakerMicTestingOnlogin,
        InactivityUser,
        InactivityTimeoutUser,
        InactivitySupervisor,
        InactivityTimeoutSupervisor,
        RegionforChat,
        ChangeStateonMissedCall,
        ChangeStateDelayOnMissedCall,
        StateNameAfterMissed,
        AvailableStatesAfterMissed,
        MultiWrapup,
        MultiTag,
        SLAVoice,
        SLANonVoice,
        CCPURL,
        FcrHour,
        FcrWrapup,
        FromNumber,
        ApiKey,
        MinimumCallHandled,
        NumberOfDays,
        MinumumCallTime,
        EnableVideoCall,
        EnableCallRecording,
        UpdateWrapupTag,
        UpdateWrapupTagIE,
        UpdateWrapupTagRecentAct,
        EnableChatTranslate,
        EnableRecentActivitiesAgent,
        EnableRecentActivitiesSupervisor,
        SentimentScoreAgent,
        SentimentScoreSupervisor,
        AgentRecordValue,
        SupervisorRecordValue,
        DownloadRecording,
        SupervisorDeleteRecording,
        SupervisorDeleteChatTranscript,
        SupervisorDeleteEmailTranscript,
        AgentToAgentChat,
        AgentFeedback,
        ChatRedactionEnabled,
        SMS,
        AzureADAccessLink,
        ShowOrgList,
        EnablePlaybackInteractionHistory,
        EnablePlaybackRecentActivties,
        TaskContactFlowId,
        EnableSequenceShift,
        PayshieldQuickConnect,
        IframHostNameForPayshield,
        PayshieldToken,
        GlobalUserName,
        CRM_Lite,
        Timezone,
        DateFormat,
        EnableInternalCalling,
        Ringer,
        TaskManagement,
        EnableAgentTranscriptInteractionHistory,
        EnableAgentTranscriptRecentActivity,
        EnableSupervisorTranscriptInteractionExplorer,
        EnableSupervisorTranscriptInteractionHistory,
        EnableSupervisorTranscriptRecentActivity,
        Id
    ];

    let result = await rds.getRecordFromRDS(conDB, sql, field);
    try {
        console.log("Ending SECOND Conntion Now", conDB.threadId);
        await rds.endConnection(conDB);
        console.log("Connection Ended Successfully");
    }
    catch (err) {
        console.log("ERROR IN END CONNECTON", err);
        console.log("THREADiD", conDB.threadId);
    }
    let affectedRows = result.affectedRows;

    if (result && affectedRows > 0) {
        let response = {
            status: 200,
            message: "Data has been updated successfully",
            body: null,
        };
        callback(null, response);
    }
    else {
        callback(null, {
            status: 404,
            message: "Id not found",
            body: null,
        });
    }
};
async function getCrossAccount(UserId) {
    let client;
    const con = await rds.createConnectionwithDB('omningage', false);

    let aesDecrypt = CryptoJS.AES.decrypt(UserId, 'awslambda-aes-encryption-key');
    const CustomerId = aesDecrypt.toString(CryptoJS.enc.Utf8);

    const sqlQuery = `SELECT CrossAccountRole,Region,AWSConnectNo,AWSCustomerID, CTRStreamARN from OmniCustomerDetails where AWSCustomerID = ?`;
    console.log({ sqlQuery });
    const resultOfCrossAccountQuery = await rds.getRecordFromRDS(con, sqlQuery, [CustomerId]);
    console.log({ resultOfCrossAccountQuery });
    await rds.endConnection(con);
    if (resultOfCrossAccountQuery[0]?.CrossAccountRole) {
        let stsParams = {
            RoleArn: resultOfCrossAccountQuery[0]?.CrossAccountRole,
            DurationSeconds: 1200,
            RoleSessionName: "cross-account-lambda-session" // any string
        };
        let stsCommand = new AssumeRoleCommand(stsParams);
        const stsResp = await stsClient.send(stsCommand);
        client = new ConnectClient({
            region: resultOfCrossAccountQuery[0]?.Region,
            credentials: {
                accessKeyId: stsResp.Credentials.AccessKeyId,
                secretAccessKey: stsResp.Credentials.SecretAccessKey,
                sessionToken: stsResp.Credentials.SessionToken,
            }
        })
    }
    else {
        client = new ConnectClient({ region: resultOfCrossAccountQuery[0]?.Region });
    }
    return { resultOfCrossAccountQuery, client };
}



async function checkSentimentIdExist(conDB, Id) {
    const checkIfExist = `Select SentimentAssociationId from Application_Configurations WHERE Id = ?`
    const checkSentimentId = await rds.getRecordFromRDS(conDB, checkIfExist, [Id]);
    console.log("SentimentAssociationId ", checkSentimentId);
    return checkSentimentId;
}

async function handlingRealtimeSentiment(resultOfCrossAccountQuery, client, conDB, Id, EnableRealtimeSentiment) {
    if (EnableRealtimeSentiment === true) {
        let checkId = await checkSentimentIdExist(conDB, Id);
        console.log({ checkId })
        if (!(checkId[0].SentimentAssociationId && checkId[0].SentimentAssociationId != 0)) {
            const params = {
                InstanceId: resultOfCrossAccountQuery[0]?.AWSConnectNo,
                ResourceType: "REAL_TIME_CONTACT_ANALYSIS_SEGMENTS",
                StorageConfig: {
                    StorageType: "KINESIS_STREAM",
                    KinesisStreamConfig: {
                        StreamArn: resultOfCrossAccountQuery[0]?.CTRStreamARN /* required */
                    }

                }
            };
            console.log({ params });
            const command = new AssociateInstanceStorageConfigCommand(params);
            const response = await client.send(command);
            console.log("in if: ", response);
            const queryToUpdateAssociationId = `UPDATE Application_Configurations SET SentimentAssociationId = ? WHERE  Id=?`;
            const resultOfUpdateAssociationId = await rds.getRecordFromRDS(conDB, queryToUpdateAssociationId, [response.AssociationId, Id]);
            console.log({ resultOfUpdateAssociationId });
        }



    }
    else if (EnableRealtimeSentiment === false) {
        let checkId = await checkSentimentIdExist(conDB, Id);
        console.log("in else if: ");
        if (checkId[0].SentimentAssociationId && checkId[0].SentimentAssociationId != 0) {
            const input = {
                AssociationId: checkId[0]?.SentimentAssociationId,
                /* required */
                InstanceId: resultOfCrossAccountQuery[0]?.AWSConnectNo,
                /* required */
                ResourceType: "REAL_TIME_CONTACT_ANALYSIS_SEGMENTS"
                /* required */
            };
            console.log("in else if: ", input);
            const command = new DisassociateInstanceStorageConfigCommand(input);
            const response = await client.send(command);
            console.log({ response });
            const queryTodeleteAssociationId = `UPDATE Application_Configurations SET SentimentAssociationId = ? WHERE Id=?`
            const resultOfdeleteAssociationId = await rds.getRecordFromRDS(conDB, queryTodeleteAssociationId, [0, Id]);
            console.log({ resultOfdeleteAssociationId });
        }


    }
}
