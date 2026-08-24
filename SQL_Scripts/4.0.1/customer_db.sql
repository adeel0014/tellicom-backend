INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES
    ('ContextSummary', '0', 'System'),
    ('AIFeature', '0', 'System');

-- OMNI-22596 Create Table AgentLLMTokenConsumption --

CREATE TABLE `AgentLLMTokenConsumption` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `monthYear` Varchar(100) NOT NULL,
  `agentId` VARCHAR(50) DEFAULT NULL,
  `agentName` VARCHAR(255) NOT NULL,
  `totalConsumedToken` INT DEFAULT 0,
  `createdAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_agent_id` (`agentId`, `monthYear`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- OMNI-22596 Adding Columns in Admin_Configurations_V2 --

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES 
('AgentTokenBaseAiAccessControl', '0', 'System'),
('AgentTokenLimitValue', '0', 'System');


INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES
    ('CasesForEmail', '0', 'System'),
    ('CustomerProfileForEmail', '0', 'System');

INSERT INTO Omningage.Admin_Configurations_V2 (configName, value, role)
VALUES 
('AgentToAgentCall', '0', 'System')


-- updated stored procedure for Team Reports --
DELIMITER $$
CREATE DEFINER=`admin`@`%` PROCEDURE `TeamReports`(
	pUserName varchar(50),
    pReportName varchar(100),
    pStartDate date,
    pEndDate date
)
BEGIN
		DECLARE hId VARCHAR(255);  
         SELECT UserHierarchyGroupId INTO hId from Users where UserName = pUserName and isDeleted = 0 limit 1;
		set @rand_no := ROUND((RAND() * (10000-1))+1);
        
        DROP TEMPORARY TABLE IF EXISTS tmpUsers;
        
        CREATE TEMPORARY TABLE IF NOT EXISTS tmpUsers
        (
			UserId VARCHAR(50)
        );
    	  
		
		

        INSERT INTO tmpUsers 
		
		SELECT Distinct UserId from Users Where isDeleted = 0 AND UserHierarchyGroupId 
    	in(
			SELECT Distinct HierarchyId from Hierarchy_Path where ParentId = hId
    	);            
	  
		IF pReportName = 'WrapupData'
        THEN
         IF pStartDate IS NULL AND pEndDate IS NULL
         THEN
            SELECT Call_Detail.UserId,Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Call_Detail
			INNER JOIN Users on Call_Detail.UserId = Users.UserId
			INNER JOIN Contact_Wrapup on Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes on Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
			INNER JOIN tmpUsers TU on Users.UserId = TU.UserId
            WHERE Call_Detail.InitiationTimestamp >= NOW() - INTERVAL 1 DAY;
		 ELSEIF pStartDate = pEndDate
         THEN 
			SELECT Call_Detail.UserId,Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Call_Detail
			INNER JOIN Users on Call_Detail.UserId = Users.UserId
			INNER JOIN Contact_Wrapup on Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes on Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
			INNER JOIN tmpUsers TU on Users.UserId = TU.UserId
            WHERE date(Call_Detail.InitiationTimestamp) = pStartDate;        
         ELSE
			SELECT Call_Detail.UserId,Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Call_Detail
			INNER JOIN Users on Call_Detail.UserId = Users.UserId
			INNER JOIN Contact_Wrapup on Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes on Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
			INNER JOIN tmpUsers TU on Users.UserId = TU.UserId
            WHERE date(Call_Detail.InitiationTimestamp) BETWEEN pStartDate AND pEndDate;  			
		 END IF;
		ELSEIF pReportName = 'QueueStats'
        THEN
			
			   SELECT Queue_Detail.QueueName FROM Call_Detail
               INNER JOIN tmpUsers TU on Call_Detail.UserId = TU.UserId
               INNER JOIN Queue_Detail on Queue_Detail.QueueId = Call_Detail.QueueId;
		ELSEIF pReportName = 'QueueSLA'
        THEN
		 IF pStartDate IS NULL AND pEndDate IS NULL
         THEN
			SELECT d.QueueName, d.RoutingProfileName, d.EnqueueTime,d.DequeueTime,timestampdiff(SECOND,d.EnqueueTime,d.DequeueTime) as difference
            FROM  Call_Detail d
			INNER JOIN tmpUsers TU on d.UserId = TU.UserId
            WHERE d.InitiationTimestamp >= NOW() - INTERVAL 1 DAY 
            AND d.QueueName IS NOT null;
		 ELSEIF pStartDate = pEndDate
		 THEN
			SELECT d.QueueName, d.RoutingProfileName, d.EnqueueTime,d.DequeueTime,timestampdiff(SECOND,d.EnqueueTime,d.DequeueTime) as difference
            FROM  Call_Detail d
			INNER JOIN tmpUsers TU on d.UserId = TU.UserId
            WHERE date(d.InitiationTimestamp) = pStartDate 
            AND d.QueueName IS NOT null;
		 ELSE
			SELECT d.QueueName, d.RoutingProfileName, d.EnqueueTime,d.DequeueTime,timestampdiff(SECOND,d.EnqueueTime,d.DequeueTime) as difference
            FROM  Call_Detail d
			INNER JOIN tmpUsers TU on d.UserId = TU.UserId
            WHERE date(d.InitiationTimestamp) between pStartDate and pEndDate 
            AND d.QueueName IS NOT null;         
		 END IF;
		ELSEIF pReportName = 'NpsScore'
        THEN
         IF pStartDate IS NULL AND pEndDate IS NULL
         THEN
			SELECT  Call_Detail.QueueName, Call_Detail.ContactId as FeedbackId, Call_Detail.Feedback as Score, Users.UserName, Call_Detail.InitiationTimestamp as DaTETIME 
            FROM Call_Detail 
            INNER JOIN Users on Call_Detail.UserId = Users.UserId
            INNER JOIN tmpUsers TU on Users.UserId = TU.UserId
            AND date(Call_Detail.InitiationTimestamp) = CURDATE() and Call_Detail.Feedback is not null and Call_Detail.Feedback <> 'Null';
		 ELSEIF  pStartDate = pEndDate
		 THEN
			SELECT  Call_Detail.QueueName, Call_Detail.ContactId as FeedbackId, Call_Detail.Feedback as Score, Users.UserName, Call_Detail.InitiationTimestamp as DaTETIME 
            FROM Call_Detail 
            INNER JOIN Users on Call_Detail.UserId = Users.UserId
            INNER JOIN tmpUsers TU on Users.UserId = TU.UserId
            AND date(Call_Detail.InitiationTimestamp) = pStartDate and Call_Detail.Feedback is not null and Call_Detail.Feedback <> 'Null';				
		 ELSE
			SELECT  Call_Detail.QueueName, Call_Detail.ContactId as FeedbackId, Call_Detail.Feedback as Score, Users.UserName, Call_Detail.InitiationTimestamp as DaTETIME 
            FROM Call_Detail 
            INNER JOIN Users on Call_Detail.UserId = Users.UserId
            INNER JOIN tmpUsers TU on Users.UserId = TU.UserId
            AND date(Call_Detail.InitiationTimestamp) BETWEEN pStartDate AND pEndDate and Call_Detail.Feedback is not null and Call_Detail.Feedback <> 'Null';	
         END IF;   
		ELSEIF pReportName = 'AgentByTeam'
        THEN
			
			SELECT a.CurrentState,
					a.CurrentStateTime,
					a.CurrentContactState,
					a.CurrentContactStartTime,
					a.UserId,
					a.EventTimeStamp,
					a.EventType
			FROM User_Event_Detail_Realtime a
				INNER JOIN (SELECT MAX(EventTimeStamp) as EventTimeStamp 
						from User_Event_Detail
						group by UserId) as b 
						ON 
						a.EventTimeStamp=b.EventTimeStamp
				INNER JOIN tmpUsers TU ON a.UserId=TU.UserId
                group by a.UserId, a.CurrentState, a.UserId,a.EventTimeStamp,a.EventType
				ORDER BY a.EventTimeStamp DESC;

        END IF;
    


END$$
DELIMITER ;
-- stored procedure for Team Reports --