CREATE DEFINER=`admin`@`%` PROCEDURE `Wallboard`(
)
BEGIN
		DECLARE vTotalUsers INT;
	DROP TEMPORARY TABLE IF EXISTS tmpDuplicateInfo;
    DROP TEMPORARY TABLE IF EXISTS tmpUserEventDetail;
    DROP TEMPORARY TABLE IF EXISTS tmpUserEventDetailCopy;
   # DROP TEMPORARY TABLE IF EXISTS tmpBusyContact;
    DROP TEMPORARY TABLE IF EXISTS tmpStates;

	CREATE TEMPORARY TABLE IF NOT EXISTS tmpUserEventDetail AS
		SELECT CONCAT(U.FirstName,' ',U.LastName) AS AgentName,
			   U.UserId,
			   LO.EventType,
               LO.EventTimeStamp AS CurrentStateTime,
			   LO.CurrentStateTime AS CurrentTime,
			   LO.PreviousStateTime,
               LO.CurrentContactState,
               LO.CurrentState,
			   LO.PreviousState,
               LO.PreviousContactState,
               LO.PreviousContactStartTime
		FROM User_Event_Detail LO
		INNER JOIN Users U ON U.UserId = LO.UserId
        AND date(LO.EventTimeStamp) = curdate();

		CREATE TEMPORARY TABLE IF NOT EXISTS tmpStates AS
				SELECT UserId,
			   SUM(if((PreviousState != 'Available' AND PreviousState != 'Offline' AND (CurrentState != 'Available' OR CurrentState != 'Offline')),TIMESTAMPDIFF(Second,PreviousStateTime,EventTimeStamp),0)) AS NotReady,
			   SUM(if((PreviousContactState = 'ENDED' AND CurrentContactState = 'null') ,TIMESTAMPDIFF(Second,PreviousContactStartTime,EventTimeStamp),0)) AS WrapUp,	
			   SUM(if((UED.PreviousState  = 'Available' 
						AND UED.CurrentState = 'Available'
                        AND UED.PreviousContactState = 'CONNECTED'
                        AND UED.CurrentContactState = 'ENDED'
                        AND UED.PreviousContactState is not null
                        AND UED.CurrentContactState is not null
					   )
                       OR
                       (UED.PreviousState = 'Available'
						AND UED.CurrentState = 'Available'
						AND UED.PreviousContactState = 'CONNECTED'
						AND UED.CurrentContactState = 'CONNECTED_ONHOLD'
                        AND UED.PreviousContactState is not null
                        AND UED.CurrentContactState is not null
					   )
                       OR
                       (UED.PreviousState = 'Available'
						AND UED.CurrentState = 'Available'
						AND UED.PreviousContactState = 'CONNECTED_ONHOLD'
						AND UED.CurrentContactState = 'CONNECTED'
						),TIMESTAMPDIFF(Second,PreviousContactStartTime,EventTimeStamp),0)) AS BusyTime	
        FROM User_Event_Detail UED where date(UED.EventTimeStamp) = curdate() and date(UED.CurrentStateTime) = curdate()
        GROUP BY UserId;
		
		CREATE TEMPORARY TABLE IF NOT EXISTS tmpUserEventDetailCopy AS
        SELECT * FROM tmpUserEventDetail;


		CREATE TEMPORARY TABLE IF NOT EXISTS tmpDuplicateInfo AS
		SELECT  LoggedIn.AgentName,LoggedIn.UserId AS AgentId,LoggedIn.CurrentStateTime AS LogInTime,COALESCE((SELECT LoggedOf.CurrentStateTime 
							  FROM tmpUserEventDetailCopy AS LoggedOf 
							  WHERE LoggedOf.UserId=LoggedIn.UserId AND LoggedOf.EventType='LOGOUT' AND LoggedOf.CurrentStateTime>LoggedIn.CurrentStateTime 
							  ORDER BY LoggedOf.CurrentTime ASC
							  LIMIT 1),NOW()
							  ) AS LogOutTime,
							  CASE WHEN PreviousState = 'Available' AND CurrentState = 'Available'
								   THEN TIMESTAMPDIFF(Second,PreviousStateTime,CurrentTime)
								   ELSE 0
							  END IdleTime                                                            
		FROM tmpUserEventDetail AS LoggedIn
		WHERE LoggedIn.EventType='LOGIN'
		ORDER BY LoggedIn.UserId,LoggedIn.CurrentStateTime;  
		
	/*	CREATE TEMPORARY TABLE IF NOT EXISTS tmpBusyContact AS
		SELECT UserId,SUM(COALESCE(AgentInteractionDuration,0) + COALESCE(CustomerHoldDuration,0)) AS BusyTime 
        FROM Reporting_Call_Detail WHERE date(InitiationTimestamp) = curdate()
		GROUP BY UserId;
     */   
		SELECT t.AgentName, 
			   (TS.BusyTime + TS.WrapUp + NotReady) AS LoggedTime, 
			   TS.BusyTime AS BusyTime,
               TS.WrapUp,
               NotReady
        FROM (
				SELECT ROW_NUMBER () Over (PARTITION BY AgentId,LogOutTime ORDER BY AgentId, LogInTime) AS RN,tmp.* FROM tmpDuplicateInfo tmp) AS t
        LEFT JOIN tmpStates TS ON TS.UserId = t.AgentId
		#WHERE RN = 1
		GROUP BY t.AgentId;
        
        SELECT count(1) into vTotalUsers FROM Users;
        
        SELECT ROUND((SUM(ifnull(if((UED.CurrentContactState = 'null' AND UED.CurrentState = 'Available'),1,0),0))/vTotalUsers)*100,2) AS 'Ready',
			   ROUND((SUM(ifnull(if(UED.CurrentState = 'Not Ready',1,0),0))/vTotalUsers)*100,2) AS NotReady,
               ROUND((SUM(ifnull(if((UED.PreviousState  = 'Available' 
						AND UED.CurrentState = 'Available'
                        AND UED.PreviousContactState = 'CONNECTED'
                        AND UED.CurrentContactState = 'ENDED'
					   )
                       OR
                       (UED.PreviousState = 'Available'
						AND UED.CurrentState = 'Available'
						AND UED.PreviousContactState = 'CONNECTED'
						AND CurrentContactState = 'AFTER_CONTACT_WORK'
					   )
                       OR
                       (UED.PreviousState = 'Available'
						AND UED.CurrentState = 'Available'
						AND UED.PreviousContactState = 'CONNECTED'
						AND UED.CurrentContactState = 'CONNECTED_ONHOLD'
					   )
                       OR
                       (UED.PreviousState = 'Available'
						AND UED.CurrentState = 'Available'
						AND UED.PreviousContactState = 'CONNECTED'
						AND UED.CurrentContactState = 'CONNECTED'
					   )
                       OR
                       (UED.PreviousState = 'Available'
						AND UED.CurrentState = 'Available'
						AND UED.PreviousContactState = 'CONNECTED_ONHOLD'
						AND UED.CurrentContactState = 'CONNECTED'
						),1,0),0))/vTotalUsers)*100,2) AS Busy,
               ROUND((SUM(if(UED.CurrentContactState = 'AFTER_CONTACT_WORK',1,0) 
               OR (PreviousContactState = 'AFTER_CONTACT_WORK' AND CurrentContactState = 'AFTER_CONTACT_WORK')
               OR (PreviousContactState = 'CONNECTED' AND CurrentContactState = 'AFTER_CONTACT_WORK')
               )/vTotalUsers)*100,2) AS 'Wrap-up'
        FROM User_Event_Detail UED
        INNER JOIN (SELECT MAX(EventTimeStamp) as EventTimeStamp, UserId 
					FROM User_Event_Detail
					GROUP BY UserId) as MaxTime ON UED.EventTimeStamp=MaxTime.EventTimeStamp
										 AND UED.UserId = MaxTime.UserId
        WHERE date(UED.EventTimeStamp) = curdate();
          
	   SELECT SUM(if(Channel IN ('CHAT','WEB','WHATSAPP','FACEBOOK'),TIMESTAMPDIFF(Second,ifnull(EnqueueTime,0),ifnull(DequeueTime,0)),0)) AS Chat_WaitTime,
			  SUM(if(Channel = 'Email',TIMESTAMPDIFF(Second,ifnull(EnqueueTime,0),ifnull(DequeueTime,0)),0)) AS Email_WaitTime,
              SUM(if(Channel = 'Voice',TIMESTAMPDIFF(Second,ifnull(EnqueueTime,0),ifnull(DequeueTime,0)),0)) AS Voice_WaitTime              
	   FROM Reporting_Call_Detail
       WHERE date(InitiationTimestamp) = curdate(); #BETWEEN '2021-08-01 10:31:51' AND    '2021-08-25 10:31:51';#
       
	   SELECT SUM(if(Channel IN ('CHAT','WEB','WHATSAPP','FACEBOOK'),(ifnull(AgentInteractionDuration,0)+ifnull(CustomerHoldDuration,0)+ifnull(ACW,0)),0)) AS Chat,
			  SUM(if(Channel = 'Email',(ifnull(AgentInteractionDuration,0)+ifnull(CustomerHoldDuration,0)+ifnull(ACW,0)),0)) AS Email,
              SUM(if(Channel = 'Voice',(ifnull(AgentInteractionDuration,0)+ifnull(CustomerHoldDuration,0)+ifnull(ACW,0)),0)) AS Voice              
	   FROM Reporting_Call_Detail
       WHERE date(InitiationTimestamp) = curdate(); 
       
	   SELECT DAYNAME(date(InitiationTimestamp)) AS Day_Name,
			  SUM(if(ConnectedToAgentTimestamp IS NOT NULL AND QueueName IS NOT NULL,1,0)) AS Answerd
		FROM  Reporting_Call_Detail
       WHERE date(InitiationTimestamp) BETWEEN DATE_ADD(curdate(), INTERVAL -7 DAY) AND curdate() - 1
	   GROUP BY DAYOFWEEK(date(InitiationTimestamp))
       ORDER BY date(InitiationTimestamp) DESC;
       
        

        

END