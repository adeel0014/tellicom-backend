CREATE DEFINER=`admin`@`%` PROCEDURE `GetTopPerformersByTeamTMP`(
	IN pUserName VARCHAR(500),
    IN pRangeInDays INT,
    IN pMinimumNoOfCalls INT,
    IN pMininmumCallTime INT
)
BEGIN
    DECLARE vHierarchyId VARCHAR(50);
    DECLARE vRowCount INT;
    declare vFoundRows INT;
    
    SELECT HierarchyId
	INTO vHierarchyId
	FROM tbl_UserHierarchy UH 
    INNER JOIN Users U ON U.UserId = UH.UserId 
    Where U.UserName = pUserName;  

    IF vHierarchyId IS NOT NULL   
    THEN
		DROP TEMPORARY TABLE IF EXISTS tmpCallDetail;
        DROP TEMPORARY TABLE IF EXISTS tmpUserPosition;
		IF pRangeInDays IS NULL
		THEN 
			CREATE TEMPORARY TABLE IF NOT EXISTS tmpCallDetail AS
			SELECT Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS seconds,
						COUNT(1) totalcalls,
						CD.UserId,
						U.UserName
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
				 INNER JOIN tbl_UserHierarchy UH ON CD.UserId=UH.UserId WHERE UH.HierarchyId = vHierarchyId
				 GROUP BY CD.UserId;
				 
		ELSEIF pRangeInDays > 0
		THEN
			CREATE TEMPORARY TABLE IF NOT EXISTS tmpCallDetail AS
				SELECT Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS seconds,
						COUNT(1) totalcalls,
						CD.UserId,
						U.UserName
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
				 INNER JOIN tbl_UserHierarchy UH ON CD.UserId=UH.UserId WHERE UH.HierarchyId = vHierarchyId
				 AND CD.InitiationTimestamp BETWEEN DATE_ADD(NOW(), INTERVAL -pRangeInDays Day) AND NOW()
				 GROUP BY CD.UserId;
                 
		ELSEIF pRangeInDays = 0
		THEN
			CREATE TEMPORARY TABLE IF NOT EXISTS tmpCallDetail AS
			SELECT Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS seconds,
						COUNT(1) totalcalls,
						CD.UserId,
						U.UserName
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
				 INNER JOIN tbl_UserHierarchy UH ON CD.UserId=UH.UserId WHERE UH.HierarchyId = vHierarchyId
				 AND date(CD.InitiationTimestamp) = CURDATE()
				 GROUP BY CD.UserId;
		
		END IF;
	   
		DROP TEMPORARY TABLE IF EXISTS tmpPosition;
		
/*		CREATE TEMPORARY TABLE IF NOT EXISTS tmpPosition AS
		SELECT ROW_NUMBER() OVER (
					ORDER BY seconds,totalcalls
				) AS Position, UserName, ROUND(seconds,0) AS AHT FROM tmpCallDetail;
		
	*/	
		CREATE TEMPORARY TABLE IF NOT EXISTS tmpUserPosition AS
        SELECT * FROM tmpCallDetail;
        
        SET @posistion = 0;
        
		CREATE TEMPORARY TABLE IF NOT EXISTS tmpPosition AS
		SELECT @posistion := @posistion + 1 AS Position, UserName, seconds AS AHT, totalcalls
        FROM tmpCallDetail ORDER BY seconds, totalcalls;
       
		
		SELECT Position, UserName, AHT FROM tmpPosition
        WHERE totalcalls >= ifnull(pMinimumNoOfCalls,0) AND AHT >= ifnull(pMininmumCallTime,0)
		Order by Position
		Limit 3;
		
		
		SELECT COUNT(1)
			INTO vRowCount
		FROM tmpPosition
		WHERE Username = pUserName; 
		
		IF vRowCount > 0
		THEN
			SELECT Position, UserName, AHT FROM tmpPosition WHERE Username = pUserName AND  totalcalls >= ifnull(pMinimumNoOfCalls,0) AND AHT >= ifnull(pMininmumCallTime,0); 
		ELSE
			SELECT null AS Position, pUserName As  UserName, null AS AHT;
		END IF;
	else
	
			IF pRangeInDays IS NULL 
			THEN
				SELECT 1 AS Position, 
					   pUserName As UserName, 
                       CD.UserId,
					   Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS AHT 
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
                 WHERE U.UserName = pUserName
                 GROUP BY CD.UserId
                 HAVING COUNT(1) >= ifnull(pMinimumNoOfCalls,0) AND Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) >= ifnull(pMininmumCallTime,0);
				 
				SELECT 1 AS Position, 
					   pUserName As UserName, 
                       CD.UserId,
					   Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS AHT 
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
                 WHERE U.UserName = pUserName
                 GROUP BY CD.UserId
                 HAVING COUNT(1) >= ifnull(pMinimumNoOfCalls,0) AND Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) >= ifnull(pMininmumCallTime,0);
			ELSEIF pRangeInDays > 0
			THEN
				SELECT 1 AS Position, 
					   pUserName As UserName, 
                       CD.UserId,
					   Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS AHT 
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
                 WHERE U.UserName = pUserName
				 AND CD.InitiationTimestamp BETWEEN DATE_ADD(NOW(), INTERVAL -',pRangeInDays,' Day) AND NOW()
                 GROUP BY CD.UserId
                 HAVING COUNT(1) >= ifnull(pMinimumNoOfCalls,0) AND Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) >= ifnull(pMininmumCallTime,0);
				 
				SELECT 1 AS Position, 
					   pUserName As UserName, 
                       CD.UserId,
					   Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS AHT 
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
                 WHERE U.UserName = pUserName
				 AND CD.InitiationTimestamp BETWEEN DATE_ADD(NOW(), INTERVAL -',pRangeInDays,' Day) AND NOW()
                 GROUP BY CD.UserId
                 HAVING COUNT(1) >= ifnull(pMinimumNoOfCalls,0) AND Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) >= ifnull(pMininmumCallTime,0);
			ELSEIF pRangeInDays = 0
			THEN
				SELECT 1 AS Position, 
					   pUserName As UserName, 
                       CD.UserId,
					   Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS AHT 
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
                 WHERE U.UserName = pUserName
				 AND date(CD.InitiationTimestamp) = CURDATE()
                 GROUP BY CD.UserId
                 HAVING COUNT(1) >= ifnull(pMinimumNoOfCalls,0) AND Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) >= ifnull(pMininmumCallTime,0);
				 
				SELECT 1 AS Position, 
					   pUserName As UserName, 
                       CD.UserId,
					   Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) AS AHT 
				 FROM Call_Detail CD
				 INNER JOIN Users U ON CD.UserId = U.UserId
                 WHERE U.UserName = pUserName
				 AND date(CD.InitiationTimestamp) = CURDATE()
                 GROUP BY CD.UserId
                 HAVING COUNT(1) >= ifnull(pMinimumNoOfCalls,0) AND Avg(COALESCE(CD.CustomerHoldDuration,0) + COALESCE(CD.AgentInteractionDuration,0)) >= ifnull(pMininmumCallTime,0);
			END IF;
    END IF;
                    
END