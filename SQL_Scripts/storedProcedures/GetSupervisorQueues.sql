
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