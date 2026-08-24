CREATE DEFINER=`admin`@`%` PROCEDURE `Recording_Url`(
	pContactID varchar(500)
)
BEGIN
    DECLARE v_RecordingId   varchar(500);
	DECLARE v_ConnectedToAgentTimestamp DATETIME;
    DECLARE v_Location varchar(500);
    DECLARE v_Channel varchar(50);
    DECLARE v_ContactId varchar(500);
BEGIN

SELECT RecordingId, ConnectedToAgentTimestamp, Channel, ContactId
  INTO v_RecordingId, v_ConnectedToAgentTimestamp, v_Channel, v_ContactId
  FROM Reporting_Call_Detail rcd 
 WHERE rcd.ContactID = pContactID;
 
 IF v_RecordingId IS NOT NULL
  then
    Select r.Location
    into  v_Location
    from  Recordings r where r.RecordingId = v_RecordingId;
    
    Select v_ConnectedToAgentTimestamp, v_Location, v_Channel, v_ContactId;
 ELSE
   
   SELECT RecordingId, ConnectedToAgentTimestamp, Channel, ContactId
	 INTO v_RecordingId, v_ConnectedToAgentTimestamp, v_Channel, v_ContactId
	 FROM Call_Detail rcd 
	WHERE rcd.ContactID = pContactID;
    
    Select r.Location
    into  v_Location
    from  Recordings r where r.RecordingId = v_RecordingId;
    
    Select v_ConnectedToAgentTimestamp, v_Location, v_Channel, v_ContactId;
    
 END IF;
END;

END
