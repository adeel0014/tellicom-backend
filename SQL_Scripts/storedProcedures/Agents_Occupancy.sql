CREATE DEFINER=`admin`@`%` PROCEDURE `Agents_Occupancy`(
	pUserName varchar(50),
    pDateTime varchar(50)
)
BEGIN
        DECLARE hId VARCHAR(255);  
        SELECT UserHierarchyGroupId INTO hId from Users where UserName = pUserName and isDeleted = 0 limit 1;

        DROP TEMPORARY TABLE IF EXISTS tmpUsers;      
        
	SELECT AVG(AgentOccupancy) as Agents_Occupancy from RoutingProfileStats Where RoutingProfileId in (        
		SELECT Distinct RoutingProfileId from Users Where UserHierarchyGroupId 
    	in(
			SELECT Distinct HierarchyId from Hierarchy_Path where ParentId = hId
    	)
        );       
END