CREATE DEFINER=`admin`@`%` PROCEDURE `PopulateReportingCallDetail`( 

)
BEGIN

	DECLARE totalcount int;
	DECLARE trcdId int;

	INSERT INTO Transactions_Reporting_Call_Detail (StartTime) Value (now());
	SELECT LAST_INSERT_ID() into trcdId; 
	
    DROP TEMPORARY TABLE IF EXISTS tmpCallData;
	CREATE TEMPORARY TABLE IF NOT EXISTS tmpCallData AS 
	(SELECT * 
	 FROM Call_Detail as cd
	 WHERE NOT EXISTS( SELECT 1 FROM Reporting_Call_Detail as rcd
					   WHERE rcd.ContactId = cd.ContactId));
					   
	INSERT INTO Reporting_Call_Detail (ContactId,ContactAddress,NextContactId,PreviousContactId,Channel,
										Attributes,InitiationTimestamp,InitiationMethod,InitialContactId,
										DisconnectTimestamp,LastUpdateTimestamp,CustomerHoldDuration,
										ConnectedToAgentTimestamp,AgentInteractionDuration,
										NumberOfHolds,LongestHoldDuration,RoutingProfileName,
										WrapUpData,AgentConnectionAttempts,ConnectedToSystemTimestamp,
										MediaStream,InstanceARN,QueueName,EnqueueTime,
										DequeueTime,QueueDuration,QueueId,UserId,Feedback,
										RecordingId,UserHierarchy,Tag,CallType,ContactNotes,DNIS,ACW,FacebookId,DisconnectReason,ThreadId,OrganizationId)
	SELECT ContactId,ContactAddress,NextContactId,PreviousContactId,Channel,
										Attributes,InitiationTimestamp,InitiationMethod,InitialContactId,
										DisconnectTimestamp,LastUpdateTimestamp,CustomerHoldDuration,
										ConnectedToAgentTimestamp,AgentInteractionDuration,
										NumberOfHolds,LongestHoldDuration,RoutingProfileName,
										WrapUpData,AgentConnectionAttempts,ConnectedToSystemTimestamp,
										MediaStream,InstanceARN,QueueName,EnqueueTime,
										DequeueTime,QueueDuration,QueueId,UserId,Feedback,
										RecordingId,UserHierarchy,Tag,CallType,ContactNotes,DNIS,ACW,FacebookId,DisconnectReason,ThreadId,OrganizationId FROM tmpCallData;
	
	SELECT COUNT(1) 
	into totalcount
	from tmpCallData;
	
	UPDATE Transactions_Reporting_Call_Detail 
	SET EndTime = now(),
	NumberOfRecords = totalcount 
	WHERE Id = trcdId;

END