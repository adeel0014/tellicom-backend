CREATE DEFINER=`admin`@`%` PROCEDURE `RepeatCallers`( 
IN pHours INT,
IN isWrapUp TINYINT,
IN pStartDate datetime,
IN pEndDate datetime,
IN pOrgIds VARCHAR(1000),
IN pChennel VARCHAR(5000)
)
BEGIN
		
        DECLARE totalCalls INT;
        DECLARE totalnonFCRCalls INT;
        DECLARE nonFCRrate Decimal(18, 2);
        DECLARE FCRrate Decimal(18, 2);
        DECLARE vHoursDifference INT;
        
        SET totalCalls = 0;
        SET totalnonFCRCalls = 0;
        SET nonFCRrate = 0.0;
        SET FCRrate = 0.0;
        
        SET vHoursDifference = timestampdiff(HOUR,pStartDate,pEndDate);
        
		DROP TEMPORARY TABLE IF EXISTS tmpCallDetail;
		DROP TEMPORARY TABLE IF EXISTS tmpGroupContact;
        DROP TEMPORARY TABLE IF EXISTS tmpNonFCRCalls;		
		
        if pOrgIds IS NULL
        THEN
			CREATE TEMPORARY TABLE IF NOT EXISTS tmpCallDetail AS 
			(SELECT RCD.InitiationMethod AS InitiationMethod, 
				   RCD.ConnectedToAgentTimestamp,
                   RCD.Channel AS Channel,
				   RCD.AgentInteractionDuration AS Duration,
				   RCD.ContactAddress AS ContactAddress,
				   CONCAT(u.FirstName," ", u.LastName) as AgentName,
				   RCD.DNIS AS DNIS,
				   RCD.QueueName AS QueueName,               
				   (SELECT concat((GROUP_CONCAT(w.Name)))
					FROM Wrapup_Codes w 
					LEFT OUTER JOIN Contact_Wrapup c  ON c.WrapupId = w.WrapupId 
					WHERE c.ContactId=RCD.ContactId
					GROUP BY c.ContactId) AS WrapUpReason,
					RCD.WrapUpData AS WrapUpData,
				   (SELECT concat((GROUP_CONCAT(t.Name)))
					#GROUP_CONCAT(t.Name) 
					FROM Tag t 
					LEFT OUTER JOIN Contact_Tag c  ON c.TagId = t.TagId 
					WHERE c.ContactId=RCD.ContactId
					GROUP BY c.ContactId) AS Tag,
				   #RCD.ContactNotes AS ContactNotes,
				   (SELECT Description FROM Contact_Notes CN WHERE CN.ContactId = RCD.ContactId
					Order By IFNULL(CN.UpdatedDate,CN.CreatedDate) DESC limit 1) AS ContactNotes,
				   RCD.UserId AS UserId,
				   RCD.ContactId AS ContactId,
				   RCD.CustomerHoldDuration AS HoldTime
			 FROM Reporting_Call_Detail RCD
			 INNER JOIN Users u on u.UserId = RCD.UserId
			 WHERE InitiationTimestamp BETWEEN DATE_ADD(pEndDate, INTERVAL -pHours HOUR) AND pEndDate
               AND FIND_IN_SET(RCD.Channel, IFNULL(pChennel,RCD.Channel))
               AND vHoursDifference >= pHours
			 
			 );
        
        else
			CREATE TEMPORARY TABLE IF NOT EXISTS tmpCallDetail AS 
			(SELECT RCD.InitiationMethod AS InitiationMethod, 
				   RCD.ConnectedToAgentTimestamp,
                   RCD.Channel AS Channel,
				   RCD.AgentInteractionDuration AS Duration,
				   RCD.ContactAddress AS ContactAddress,
				   CONCAT(u.FirstName," ", u.LastName) as AgentName,
				   RCD.DNIS AS DNIS,
				   RCD.QueueName AS QueueName,               
				   (SELECT concat((GROUP_CONCAT(w.Name)))
					FROM Wrapup_Codes w 
					LEFT OUTER JOIN Contact_Wrapup c  ON c.WrapupId = w.WrapupId 
					WHERE c.ContactId=RCD.ContactId
					GROUP BY c.ContactId) AS WrapUpReason,
					RCD.WrapUpData AS WrapUpData,
				   (SELECT concat((GROUP_CONCAT(t.Name)))
					#GROUP_CONCAT(t.Name) 
					FROM Tag t 
					LEFT OUTER JOIN Contact_Tag c  ON c.TagId = t.TagId 
					WHERE c.ContactId=RCD.ContactId
					GROUP BY c.ContactId) AS Tag,
				   #RCD.ContactNotes AS ContactNotes,
				   (SELECT Description FROM Contact_Notes CN WHERE CN.ContactId = RCD.ContactId
					Order By IFNULL(CN.UpdatedDate,CN.CreatedDate) DESC limit 1) AS ContactNotes,
				   RCD.UserId AS UserId,
				   RCD.ContactId AS ContactId,
				   RCD.CustomerHoldDuration AS HoldTime
			 FROM Reporting_Call_Detail RCD
			 INNER JOIN Users u on u.UserId = RCD.UserId
			 WHERE InitiationTimestamp BETWEEN DATE_ADD(pEndDate, INTERVAL -pHours HOUR) AND pEndDate
			 AND FIND_IN_SET(RCD.Channel, IFNULL(pChennel,RCD.Channel))
   AND ( EXISTS (SELECT 1 FROM OrgnizationDDIs ODI WHERE ODI.DDI_Domains = RCD.DNIS AND FIND_IN_SET(ODI.OrgId, ifnull(pOrgIds,ODI.OrgId))) 
		 OR EXISTS (SELECT 1 FROM Organization_Email OE WHERE OE.UserName = RCD.DNIS AND FIND_IN_SET(OE.OrgId, ifnull(pOrgIds,OE.OrgId)))
         OR EXISTS (SELECT 1 FROM Organization_Facebook OFB WHERE OFB.FacebookPageId = RCD.DNIS AND FIND_IN_SET(OFB.OrgId, ifnull(pOrgIds,OFB.OrgId)))
         OR EXISTS (SELECT 1 FROM Organization_Whatsapp OW WHERE OW.WhatsappToNumber = RCD.DNIS AND FIND_IN_SET(OW.OrgId, ifnull(pOrgIds,OW.OrgId))))			 
		AND vHoursDifference >= pHours	 );
 
        end if;
        
        if vHoursDifference >= pHours
        then
			SET totalCalls = ROW_COUNT();
        end if;
         
         CREATE TEMPORARY TABLE IF NOT EXISTS tmpGroupContact AS
         SELECT TCD.ContactAddress,CW.WrapupId, Count(1) AS cnt FROM tmpCallDetail TCD
         INNER JOIN Contact_Wrapup CW ON CW.ContactId = TCD.ContactId
         GROUP BY TCD.ContactAddress,CW.WrapupId
         HAVING COUNT(1) > 1;
         
    
         
         
         
	IF isWrapUp = 0
    THEN
		CREATE TEMPORARY TABLE IF NOT EXISTS tmpNonFCRCalls AS 
		(
		SELECT DISTINCT RCD.InitiationMethod,
			   RCD.ConnectedToAgentTimestamp AS StartTime,
               RCD.Channel as Channel,
			   RCD.Duration AS Duration,
			   RCD.ContactAddress AS ContactAddress,#'Calling Number',
               RCD.AgentName AS Agent,
               RCD.QueueName AS Queue,
               RCD.Duration AS TalkTime,
               RCD.DNIS AS DNIS, #'Called Number',
               '' AS WrapUpReason, #'Wrap-Up Reason',
               RCD.Tag AS Tag,
               RCD.ContactNotes AS Notes,
               RCD.UserId AS UserId,
               RCD.ContactId AS ContactId
		FROM tmpCallDetail RCD
        INNER JOIN tmpGroupContact TGC ON TGC.ContactAddress = RCD.ContactAddress
        AND FIND_IN_SET(TGC.WrapupId,REPLACE(REPLACE(RCD.WrapUpData,'[',''),']','') )
        ORDER BY RCD.ContactAddress);
        
        SET totalnonFCRCalls = ROW_COUNT();
        
	ELSE 
		CREATE TEMPORARY TABLE IF NOT EXISTS tmpNonFCRCalls AS 
		(
		SELECT DISTINCT RCD.InitiationMethod,
			   RCD.ConnectedToAgentTimestamp AS StartTime,
               RCD.Channel as Channel,
			   RCD.Duration AS Duration,
			   RCD.ContactAddress AS ContactAddress,#'Calling Number',
               RCD.AgentName AS Agent,
               RCD.QueueName AS Queue,
               RCD.Duration AS TalkTime,
               RCD.DNIS AS DNIS, #'Called Number',
               RCD.WrapUpReason AS WrapUpReason, #'Wrap-Up Reason',
               RCD.Tag AS Tag,
               RCD.ContactNotes AS Notes,
               RCD.UserId AS UserId,
               RCD.ContactId AS ContactId
		FROM tmpCallDetail RCD
        INNER JOIN tmpGroupContact TGC ON TGC.ContactAddress = RCD.ContactAddress
        AND FIND_IN_SET(TGC.WrapupId,REPLACE(REPLACE(RCD.WrapUpData,'[',''),']','') )
        AND ifnull(WrapUpReason,'') != '' 
        ORDER BY RCD.ContactAddress);
        
		SET totalnonFCRCalls = ROW_COUNT();
        
  
        
    END IF;	
    
    
    
    SELECT InitiationMethod,
		   StartTime,
           Channel,
		   Duration,
           ContactAddress AS 'CallingNumber',
		   Agent,
           Queue,
           TalkTime,
           DNIS AS 'CalledNumber',
           WrapUpReason AS 'Wrapup',
           Tag,
           Notes
	FROM tmpNonFCRCalls;
	
    IF totalCalls > 0
    THEN
		SET nonFCRrate = ROUND((totalnonFCRCalls/totalCalls) * 100 ,2);
        
        #SET FCRrate = 100 - nonFCRrate;
    END IF;
    
    SELECT totalCalls AS TotalNumberOfCalls, nonFCRrate AS FCR;
    
    
    SELECT totalCalls.AgentName AS AgentName,
		   COUNT(totalCalls.UserId) AS 'Calls Handlled',
           NonFCR.FCR 
    FROM tmpCallDetail totalCalls 
    INNER JOIN (
    SELECT UserId,Count(1) AS FCR FROM tmpNonFCRCalls
    WHERE UserId IS NOT NULL
    GROUP by UserId) NonFCR ON totalCalls.UserId = NonFCR.UserId
    GROUP BY totalCalls.AgentName
    ORDER BY NonFCR.FCR DESC
    LIMIT 5;
    
    SELECT WC.Name,COUNT(1) AS Value FROM tmpNonFCRCalls nFCR
    INNER JOIN Contact_Wrapup CW ON CW.ContactId = nFCR.ContactId
    INNER JOIN Wrapup_Codes WC ON WC.WrapupId = CW.WrapupId
    GROUP BY WC.WrapupId
    ORDER BY Value DESC
    Limit 1;

END