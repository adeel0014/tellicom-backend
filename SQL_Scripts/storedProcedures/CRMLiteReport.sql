CREATE DEFINER=`admin`@`%` PROCEDURE `CRMLiteReport`(
	IN pStartDate timestamp,
    IN pEndDate timestamp,
	IN pInitiationMethod Varchar(40), 
    IN pCallingNumber varchar(40)
)
BEGIN

/*		SET pStartDate = DATE(pStartDate);
        SET pStartDate = TIMESTAMP(pStartDate,'00:00:00');
		SET pEndDate = DATE(pEndDate);
        SET pEndDate = TIMESTAMP(pEndDate,'23:59:59');
*/
		SELECT  RCD.InitiationMethod AS InitiationMethod,
			   RCD.Channel AS Channel,
               RCD.ContactId as ContactId,
			   RCD.ConnectedToAgentTimestamp AS StartTime,
			   RCD.DisconnectTimestamp AS EndTime,
			   RCD.AgentInteractionDuration AS Duration,
			   RCD.ContactAddress AS CallingNumber,
               RCD.CustomerHoldDuration as CustomerHoldDuration,
               RCD.ACW as ACW,
			   RCD.DNIS AS CalledNumber,
			   (SELECT concat((GROUP_CONCAT(w.Name)))
						FROM Wrapup_Codes w 
						LEFT OUTER JOIN Contact_Wrapup c  ON c.WrapupId = w.WrapupId 
						WHERE c.ContactId=RCD.ContactId
						GROUP BY c.ContactId) Wrapup,
				(SELECT concat((GROUP_CONCAT(t.Name)))
						#GROUP_CONCAT(t.Name) 
						FROM Tag t 
						LEFT OUTER JOIN Contact_Tag c  ON c.TagId = t.TagId 
						WHERE c.ContactId=RCD.ContactId
						GROUP BY c.ContactId) AS Tag,
				(SELECT Description FROM Contact_Notes CN WHERE CN.ContactId = RCD.ContactId
						Order By IFNULL(CN.UpdatedDate,CN.CreatedDate) DESC limit 1) AS ContactNotes,
				LC.ReferenceNumber AS Reference,
				CardIdentifier AS CardIdentifier,
				ClientName AS ClientName,
				ProgramIdentifier AS ProgramIdentifier,
				CONCAT(IFNULL(CD.FirstName,"")," ", IFNULL(CD.LastName,"")) AS CallerName,
				CD.Email AS CallerEmail,
                COALESCE(CD.PrimaryPhone,CD.SecondaryPhone) AS CallerTelephone,
                LC.Escalation AS Escalation,
                LC.Resolved AS Resolved
		FROM Reporting_Call_Detail RCD
		INNER JOIN Lite_CRM LC ON LC.ContactId = RCD.ContactId
		LEFT OUTER JOIN Customer_Detail CD ON CD.Id = LC.CustomerId
		WHERE InitiationTimestamp BETWEEN pStartDate AND pEndDate
		  AND ((COALESCE(RCD.InitiationMethod,'') = COALESCE(RCD.InitiationMethod,'') AND (pInitiationMethod = '' OR pInitiationMethod IS NULL))
								   OR (FIND_IN_SET(COALESCE(RCD.InitiationMethod,''), pInitiationMethod))) 
          AND RCD.ContactAddress = COALESCE(pCallingNumber,RCD.ContactAddress) order by RCD.ConnectedToAgentTimestamp desc;

	

END