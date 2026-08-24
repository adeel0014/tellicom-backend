CREATE TABLE `Agent_Stats` (
  `UserId` varchar(45) NOT NULL,
  `AvgHandledTime` int DEFAULT NULL,
  `AvgACW` int DEFAULT NULL,
  `AgentOccupancy` decimal(10,2) DEFAULT NULL,
  `ContactsHandled` int DEFAULT NULL,
  `MissedContacts` int DEFAULT NULL,
  `AgentPositiveSentimentCount` int DEFAULT NULL,
  `AgentNegativeSentimentCount` int DEFAULT NULL,
  `AgentNeutralSentimentCount` int DEFAULT NULL,
  `CustomerPositiveSentimentCount` int DEFAULT NULL,
  `CustomerNegativeSentimentCount` int DEFAULT NULL,
  `CustomerNeutralSentimentCount` int DEFAULT NULL,
  PRIMARY KEY (`UserId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci


ALTER TABLE Sentiment ADD ParticipantRole VARCHAR(15);



CREATE INDEX idx_initiation_method ON Call_Detail (InitiationMethod);
CREATE INDEX idx_initiation_timestamp ON Call_Detail (InitiationTimestamp);
CREATE INDEX idx_channel ON Call_Detail (Channel);
CREATE INDEX idx_queue_name ON Call_Detail (QueueName);

--- Add RoutingProfileId column in table User_Event_Detail_Realtime
ALTER TABLE User_Event_Detail_Realtime ADD COLUMN `RoutingProfileId` VARCHAR(45) DEFAULT NULL;

--- Added store procedure for getting Supervisor Routing Profiles
DELIMITER $$
 
CREATE PROCEDURE getSupervisorRoutingProfiles(IN supervisorId VARCHAR(150) )
BEGIN
    SELECT DISTINCT 
        RP.RoutingProfileId, 
        RP.Name AS RoutingProfileName
    FROM 
        Routing_Profile RP
    JOIN 
        Users U ON RP.RoutingProfileId = U.RoutingProfileId
    JOIN 
        Hierarchy_Path HP ON U.UserHierarchyGroupId = HP.HierarchyId
    JOIN 
        Users UP ON HP.ParentId = UP.UserHierarchyGroupId
    WHERE 
        UP.UserId = supervisorId  AND UP.isDeleted = 0;
END$$
 
DELIMITER ;



-- optimize SP removed subquery and updated joins for better performance story Omni-19753

drop procedure if exists GetSupervisorQueues;
 
 
DELIMITER $$
 
CREATE DEFINER=`admin`@`%` PROCEDURE GetSupervisorQueues(pUserId VARCHAR(50))
BEGIN
    DECLARE hId VARCHAR(255);
 
 
    SELECT UserHierarchyGroupId INTO hId
    FROM Users
    WHERE UserId = pUserId AND isDeleted = 0;
 
   
    IF hId IS NOT NULL THEN
        SELECT DISTINCT q.QueueId
        FROM Queue_Routing_Profile q
        JOIN Users u ON u.RoutingProfileId = q.RoutingProfileId
        JOIN Hierarchy_Path hp ON u.UserHierarchyGroupId = hp.HierarchyId
        WHERE hp.ParentId = hId;
    END IF;
END $$
 
DELIMITER ;


--Stored procedure deletes call details older than 7 days in 1000 record batches. Story: Omni-19753--

drop procedure if exists Del_UED_Call_Detail_Data; 

DELIMITER $$

CREATE DEFINER=`admin`@`%` PROCEDURE `Del_UED_Call_Detail_Data`()
BEGIN
    DECLARE rows_affected INT DEFAULT 1;

    
    WHILE rows_affected > 0 DO
        DELETE FROM Call_Detail
        WHERE InitiationTimestamp < (CURRENT_TIMESTAMP - INTERVAL 7 DAY)
        LIMIT 1000;

        SET rows_affected = ROW_COUNT();
    END WHILE;
END $$

DELIMITER ;


-- Delete the previous day’s ‘user_event_detail’ data at 11:00 UTC (Pacific/Kanton 12AM). Story: OMNI-20110 --

DELIMITER $$
 
CREATE EVENT IF NOT EXISTS Delete_Old_User_Events
ON SCHEDULE 
  EVERY 1 DAY
  STARTS (CURRENT_DATE() + INTERVAL 11 HOUR)  -- 11:00 UTC, Pacific/Kanton at 12 AM
DO
BEGIN
    DELETE u
    FROM User_Event_Detail AS u
    JOIN (
        SELECT MAX(EventTimeStamp) AS max_ts
        FROM User_Event_Detail
    ) AS t
      ON u.EventTimeStamp <= t.max_ts;
END $$
 
DELIMITER ;


