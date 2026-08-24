CREATE DEFINER=`admin`@`%` PROCEDURE `AgentDetail`(
	pStartDate DATETIME,
    pEndDate DATETIME,
    pUserid VARCHAR(5000),
    pQueueIds VARCHAR(5000),
    pCallType VARCHAR(5000),
    pLimit	 INT,
    pOffset	 INT
)
BEGIN
		SELECT COUNT(*)
        FROM Reporting_Call_Detail CD
		INNER JOIN Users U ON U.UserId = CD.UserId
		WHERE 1 = 1
		#AND Channel = 'VOICE'
		AND CD.InitiationTimestamp BETWEEN  pStartDate AND pEndDate
		AND FIND_IN_SET(CD.QueueId, ifnull(pQueueIds,CD.QueueId))
		AND FIND_IN_SET(U.UserId, ifnull(pUserid,U.UserId))
		AND FIND_IN_SET(CD.InitiationMethod, ifnull(pCallType,CD.InitiationMethod))
        ORDER BY  CD.InitiationTimestamp desc;
        
		SELECT CONCAT(IFNULL(U.FirstName,''), ' ', IFNULL(U.LastName,'')) AS AgentName, 
		U.UserName AS AgentUsername,
		CD.InitiationTimestamp AS CallStartTime,
        CD.ContactId,
		CD.DisconnectTimestamp AS CallEndTime,
		ifnull(CD.AgentInteractionDuration,0) + ifnull(CustomerHoldDuration,0) + ifnull(CD.ACW,0) AS Duration ,
		CD.DNIS AS CalledNumber,
		CD.ContactAddress AS CallingNumber,
		CD.QueueName AS CallRoutedQueue,
		CD.AgentInteractionDuration AS TalkTime,
		CD.ACW AS WorkTime,
        CD.LongestHoldDuration as HoldTime,
		CD.InitiationMethod AS CallType,
		(SELECT GROUP_CONCAT(concat("""Id"" : ", w.WrapupId , "," , """Name"" : ", """",w.Name,"""")) FROM Wrapup_Codes w
						LEFT OUTER JOIN Contact_Wrapup c  ON c.WrapupId = w.WrapupId
						WHERE c.ContactId= CD.ContactId
						GROUP BY c.ContactId) AS WrapUpData,
		(SELECT GROUP_CONCAT(concat("""Id"" : ", t.TagId , "," , """Name"" : ", """",t.Name,"""")) FROM Tag t
						LEFT OUTER JOIN Contact_Tag c  ON c.TagId = t.TagId
						WHERE c.ContactId=CD.ContactId
						GROUP BY c.ContactId) AS ContactTags,
				 (SELECT Description FROM Contact_Notes CN
				WHERE CN.ContactId = CD.ContactId
				ORDER BY IFNULL(UpdatedDate,CreatedDate) DESC
				Limit 1) ContactNotes
		FROM Reporting_Call_Detail CD
		INNER JOIN Users U ON U.UserId = CD.UserId
		WHERE 1 = 1
		#AND Channel = 'VOICE'
		AND CD.InitiationTimestamp BETWEEN  pStartDate AND pEndDate
		AND FIND_IN_SET(CD.QueueId, ifnull(pQueueIds,CD.QueueId))
		AND FIND_IN_SET(U.UserId, ifnull(pUserid,U.UserName))
		AND FIND_IN_SET(CD.InitiationMethod, ifnull(pCallType,CD.InitiationMethod))
        LIMIT pLimit OFFSET pOffset;


END
