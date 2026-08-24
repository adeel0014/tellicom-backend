CREATE DEFINER=`admin`@`%` PROCEDURE `CONTACT_DETAILS`(
	pStartDate DATETIME,
    pEndDate   DATETIME,
    pChannal   LONGTEXT,
    pInitiationMethod LONGTEXT,
    puserid  LONGTEXT,
    pqueueId	LONGTEXT,
    pLimit	   INT,
    pOffset	   INT
)
BEGIN

SELECT d.ContactId, 
	   d.ContactAddress, 
       d.Channel, 
       d.InitiationTimestamp, 
       d.InitiationMethod, 
       d.RecordingID, 
       d.ConnectedToAgentTimestamp,
       d.AgentInteractionDuration, 
       d.QueueName, 
       d.DNIS, 
       d.NextContactId, 
       d.PreviousContactId, 
       d.WrapUpData, 
       d.CustomerHoldDuration,
       d.ACW, 
       d.Tag,
       (SELECT Description FROM Contact_Notes CN
        WHERE CN.ContactId = d.ContactId
		Limit 1) ContactNotes,
		d.DNIS AS DNIS,u.FirstName,u.LastName,u.UserName, d.Feedback as Score, q.QueueName,
		(SELECT concat(GROUP_CONCAT(w.Name)) FROM Wrapup_Codes w
		LEFT OUTER JOIN Contact_Wrapup c ON c.WrapupId = w.WrapupId
		WHERE c.ContactId=d.ContactId
		GROUP BY c.ContactId) AS WrapUpData,
		(SELECT concat(GROUP_CONCAT(t.Name)) FROM Tag t
		LEFT OUTER JOIN Contact_Tag c ON c.TagId = t.TagId
		WHERE c.ContactId=d.ContactId
		GROUP BY c.ContactId) AS ContactTags
    FROM Reporting_Call_Detail d
    inner JOIN Users u ON d.UserID = u.UserID
    LEFT OUTER JOIN Queue_Detail q ON d.QueueId = q.QueueId
    WHERE 1=1
    AND FIND_IN_SET(UPPER(d.Channel), IFNULL(pChannal,d.Channel))
   
    AND d.InitiationTimestamp BETWEEN pStartDate AND pEndDate
    and u.username is not null
    AND FIND_IN_SET(d.InitiationMethod, IFNULL(pInitiationMethod,d.InitiationMethod))
    AND FIND_IN_SET(upper(IFNULL(u.userId,'$')), ifnull(UPPER(puserid),IFNULL(u.userId,'$')))
    AND FIND_IN_SET(upper(IFNULL(q.QueueId,'$')), ifnull(UPPER(pqueueId),IFNULL(q.QueueId,'$')))
    AND d.AgentInteractionDuration > 0
    LIMIT pLimit OFFSET pOffset;
    
END
