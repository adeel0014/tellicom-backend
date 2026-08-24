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