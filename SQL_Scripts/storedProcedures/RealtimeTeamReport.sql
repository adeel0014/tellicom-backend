CREATE DEFINER=`admin`@`%` PROCEDURE `RealtimeTeamReport`(pUserId INT)
BEGIN
    DECLARE hId VARCHAR(255);
    DECLARE spIds VARCHAR(500);
    -- Step 1: Get hierarchy group of the user (fast, PK lookup)
    SELECT UserHierarchyGroupId 
    INTO hId 
    FROM Users 
    WHERE UserId = pUserId 
      AND isDeleted = 0;
    -- Step 2: Get supervisor SecurityProfileIds (DISTINCT avoids duplicates)
    SELECT GROUP_CONCAT(DISTINCT SecurityProfileId) 
    INTO spIds 
    FROM SecurityProfileMappings 
    WHERE OmningageRole = 'Supervisor';
    -- Step 3: Use CTE for Users (reduces repetition)
    WITH base_users AS (
        SELECT 
            UserId,
            UserName,
            CONCAT(FirstName, ' ', LastName) AS AgentName,
            SecurityProfileIds,
            UserHierarchyGroupId,
            isDeleted
        FROM Users
    )
    (
        -- Agents in child hierarchy (Level 1)
        SELECT 
            bu.UserId,
            bu.UserName,
            bu.AgentName,
            bu.SecurityProfileIds,
            1 AS HierarchyLevel
        FROM base_users bu
        JOIN Hierarchy_Path hp 
          ON bu.UserHierarchyGroupId = hp.HierarchyId
        WHERE bu.isDeleted = 0
          AND hp.ParentId = hId
        UNION ALL
        -- Supervisors in parent hierarchy (Level 2, using REGEXP fix for CSV overlap)
        SELECT 
            bu.UserId,
            bu.UserName,
            bu.AgentName,
            bu.SecurityProfileIds,
            2 AS HierarchyLevel
        FROM base_users bu
        WHERE bu.UserHierarchyGroupId = (
                  SELECT ParentGroupId 
                  FROM Hierarchy_Group 
                  WHERE HierarchyId = hId
              )
          AND (
              CONCAT(',', spIds, ',') 
              REGEXP CONCAT(',(', REPLACE(bu.SecurityProfileIds, ',', '|'), '),')
          )
    );
END;