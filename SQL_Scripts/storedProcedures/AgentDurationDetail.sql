CREATE DEFINER=`admin`@`%` PROCEDURE `AgentDurationDetail`(
	IN pUserName VARCHAR(500),
    IN pUserRole VARCHAR(500),
    IN pLimit	 INT,
    IN pOffset	 INT
    )
BEGIN


DECLARE vUserId VARCHAR(50);
        
        DROP TEMPORARY TABLE IF EXISTS tmpRowCount;
        CREATE TEMPORARY TABLE IF NOT EXISTS tmpRowCount
        (
			RowCount VARCHAR(50)
        );
        
		DROP TEMPORARY TABLE IF EXISTS tmpUser;
        CREATE TEMPORARY TABLE IF NOT EXISTS tmpUser
        (
			UserId VARCHAR(50)
        );
        
        SET vUserId = NULL;
        IF  pUserRole != 'admin'
        THEN
			SELECT UserId INTO vUserId FROM Users Where UserName = pUserName;
        END IF;
        
        INSERT INTO tmpUser
		WITH RECURSIVE cte (UserId, ParentUserId) as (
        SELECT     UserId, ParentUserId
		  FROM      User_Hierarchy          
		  WHERE     CASE WHEN vUserId IS NULL THEN (ParentUserId = ParentUserId OR ParentUserId IS NULL) ELSE FIND_IN_SET(vUserId,ParentUserId) END
		  UNION ALL
		  SELECT     UH.UserId, UH.ParentUserId
		  FROM       User_Hierarchy UH
		  INNER JOIN cte
				  ON UH.ParentUserId = cte.UserId
		)       
       SELECT UserId FROM cte
       UNION ALL
       SELECT vUserId;
       

INSERT INTO tmpRowCount
Select Count(Cou.ContactId) RowCount
  From
(
select CD.ContactId
  from Reporting_Call_Detail CD 
  LEFT OUTER JOIN Customer_Detail CDE ON (CD.ContactAddress = CDE.PrimaryPhone OR CD.FacebookId = CDE.FacebookId)
  LEFT OUTER JOIN Users U ON U.UserId = CD.UserId
  INNER JOIN tmpUser TU ON TU.UserId = CD.UserId where CD.PreviousContactId is null
  Group By
	   CD.ContactId
) Cou;

select RowCount 
  from tmpRowCount;

select CD.ContactId,
	   CD.PreviousContactId,
       CD.NextContactId,
       CD.Channel,
	   CD.InitiationTimestamp,
	   CD.AgentInteractionDuration,
       CD.CustomerHoldDuration,
       CD.ACW,
       CD.ContactAddress,
       CD.UserId,
       CD.QueueName,
       CD.QueueDuration,
       CD.DNIS,
       CD.Feedback,
       CDE.FirstName,
       CDE.LastName,
       U.UserName,
       r.Location,
       et.Deleted,
       CD.InitiationMethod,
       CD.ThreadId
  from Reporting_Call_Detail CD 
  LEFT OUTER JOIN Customer_Detail CDE ON (CD.ContactAddress = CDE.PrimaryPhone OR CD.FacebookId = CDE.FacebookId)
  LEFT OUTER JOIN Users U ON U.UserId = CD.UserId
  LEFT OUTER JOIN Recordings r ON r.RecordingId = CD.RecordingId
  LEFT OUTER JOIN Email_Thread et ON et.ThreadId = CD.ThreadId
  INNER JOIN tmpUser TU ON TU.UserId = CD.UserId 
  where (Case 
		when CD.Channel = 'EMAIL'
		then 1 = 1
        when CD.InitiationMethod = 'CALLBACK'
        then 1 = 1
		else
		CD.PreviousContactId is null
		end)
  Group By
	   CD.ContactId,
	   CD.PreviousContactId,
       CD.NextContactId,
       CD.Channel,
	   CD.InitiationTimestamp,
	   CD.AgentInteractionDuration,
       CD.CustomerHoldDuration,
       CD.ACW,
       CD.ContactAddress,
       CD.UserId,
       CD.QueueName,
       CD.QueueDuration,
       CD.DNIS,
       CD.Feedback,
       CDE.FirstName,
       CDE.LastName,
       U.UserName,
       CD.InitiationMethod,
       CD.ThreadId
  Order by CD.InitiationTimestamp desc 
  LIMIT pLimit OFFSET pOffset;
  
END
