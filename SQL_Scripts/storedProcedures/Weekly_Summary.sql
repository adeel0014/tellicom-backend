CREATE DEFINER=`admin`@`%` PROCEDURE `Weekly_Summary`(
	pUserName varchar(50),
	pCurrentDate date
)
BEGIN
        DECLARE hId VARCHAR(255);  
        SELECT UserHierarchyGroupId INTO hId from Users where UserName = pUserName;

        DROP TEMPORARY TABLE IF EXISTS tmpUsers;
        
        CREATE TEMPORARY TABLE IF NOT EXISTS tmpUsers
        (
			UserId VARCHAR(50)
        );
        
        INSERT INTO tmpUsers
		SELECT Distinct UserId from Users Where UserHierarchyGroupId 
    	in( SELECT 	HierarchyId from Hierarchy_Group  where HierarchyId = hId OR ParentGroupId = hId ); 
          
	    DROP TEMPORARY TABLE IF EXISTS tmpQueue;
        
        CREATE TEMPORARY TABLE IF NOT EXISTS tmpQueue
        SELECT Distinct QueueId from Queue_Routing_Profile where RoutingProfileId in (
		SELECT Distinct RoutingProfileId from Users Where UserHierarchyGroupId 
    	in( SELECT 	HierarchyId from Hierarchy_Group  where HierarchyId = hId OR ParentGroupId = hId ));
      
        Select Tempt.InitiationTimestamp,
			   SUM(Tempt.INBOUND_COUNT) INBOUND_COUNT,
			   SUM(Tempt.OUTBOUND_COUNT) OUTBOUND_COUNT,
			   SUM(Tempt.Abandoned_COUNT) Abandoned_COUNT
		From
		(
		Select DATE(Temp.InitiationTimestamp) InitiationTimestamp,
			   Temp.INBOUND_COUNT INBOUND_COUNT,
			   Temp.OUTBOUND_COUNT OUTBOUND_COUNT,
			   Temp.Abandoned_COUNT Abandoned_COUNT,
			   Case when Temp.INBOUND_COUNT = 0 and Temp.OUTBOUND_COUNT = 0 and Temp.Abandoned_COUNT = 0
				then
			   1
			   else
			   0
			   end Emp_Rem
		From
		(
		select cd.UserId,
			   cd.QueueId,
			   cd.InitiationTimestamp,
			   Case when cd.InitiationMethod = 'INBOUND' and COALESCE(cd.AgentInteractionDuration,0) > 0 then 1
				when cd.InitiationMethod = 'INBOUND' and cd.CHANNEL = 'VOICE'  then  1
			   when cd.InitiationMethod = 'WEBRTC_API' and  COALESCE(cd.AgentInteractionDuration,0) > 0   THEN 1 
			   when cd.InitiationMethod = 'WEBRTC_API'  AND cd.CHANNEL = 'VOICE'  THEN 1
			   else
				0
			   End INBOUND_COUNT,
			   Case when cd.InitiationMethod = 'OUTBOUND' and COALESCE(cd.AgentInteractionDuration,0) <> 0
			   then
				1
				    when cd.InitiationMethod = 'INBOUND' and cd.CHANNEL <> 'VOICE'
			   then
			   1
			   else
				0
			   End OUTBOUND_COUNT,
			   0 Abandoned_COUNT,
			   cd.InitiationMethod,
			   cd.DisconnectReason,
			   cd.AgentInteractionDuration,
			   COALESCE(cd.AgentInteractionDuration,0)
		  from Call_Detail cd
		 where date(cd.InitiationTimestamp) > 
			DATE_SUB(pCurrentDate, INTERVAL 8 DAY) and 
            date(cd.InitiationTimestamp) < DATE(pCurrentDate) 
		   and cd.InitiationMethod in ('INBOUND','OUTBOUND','API','WEBRTC_API')
		   and cd.UserId in (select * from tmpUsers)
		UNION ALL
        select cd.UserId,
			   cd.QueueId,
			   cd.InitiationTimestamp,
			   0 INBOUND_COUNT,
			   0 OUTBOUND_COUNT,
			   Case when cd.InitiationMethod  in ('INBOUND','WEBRTC_API')  and cd.DisconnectReason = 'CUSTOMER_DISCONNECT' and COALESCE(cd.AgentInteractionDuration,0) = 0
			   then
				1
			   else
				0
			   End Abandoned_COUNT,
			   cd.InitiationMethod,
			   cd.DisconnectReason,
			   cd.AgentInteractionDuration,
			   COALESCE(cd.AgentInteractionDuration,0)
		  from Call_Detail cd
		 where date(cd.InitiationTimestamp) > 
			DATE_SUB(pCurrentDate, INTERVAL 8 DAY) and 
            date(cd.InitiationTimestamp) < DATE(pCurrentDate)
		   and cd.InitiationMethod in ('INBOUND','OUTBOUND','WEBRTC_API')
		   and cd.QueueId in (select * from tmpQueue)
		) Temp
		) Tempt
		Where Tempt.Emp_Rem = 0
		Group by
			  Tempt.InitiationTimestamp;


END