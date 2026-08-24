



DELETE dd
FROM DashboardDesign dd
WHERE dd.Name IN ('Agent Evaluation Dashboard', 'Supervisor Evaluation Dashboard')
  AND dd.Type = 'evaluation'
  AND dd.SecurityProfileId IN ('agent', 'supervisor');




  DELETE dw
FROM DashboardWidget dw
WHERE dw.Name IN (
  'evaluation-performance',
  'channel-based-evaluations',
  'Avg-Evaluation-Score-vs-Customer-Sentiment',
  'contact-wise-evaluation',
  'evaluation-scorecard',
  'performance-highlights',
  'total-contacts-handled-vs-evaluations-performed',
  'agent-wise-evaluations',
  'evaluation-source-comparison'
);


DROP TABLE IF EXISTS ChatParticipants;
DROP TABLE IF EXISTS Chats;



DROP TABLE IF EXISTS Evaluation_Questions;
DROP TABLE IF EXISTS Evaluation_Sections;



DROP PROCEDURE IF EXISTS RealtimeTeamReport;



CREATE DEFINER=`admin`@`%` PROCEDURE `RealtimeTeamReport`(pUserName varchar(50))
BEGIN

	DECLARE hId VARCHAR(255);
    DECLARE spIds VARCHAR(500);
    
	 SELECT UserHierarchyGroupId INTO hId from Users where UserName = pUserName and isDeleted = 0 limit 1;
    SELECT GROUP_CONCAT(SecurityProfileId) INTO spIds from SecurityProfileMappings where OmningageRole = 'Supervisor';

	SELECT UserId,UserName,concat(FirstName,' ',LastName) as AgentName,SecurityProfileIds, 1 as HierarchyLevel from Users Where 
    isDeleted = 0 AND
    UserHierarchyGroupId 
    in(
		SELECT Distinct HierarchyId from Hierarchy_Path where ParentId = hId
    )
	
    UNION ALL
	
    SELECT UserId,UserName,concat(FirstName,' ',LastName) as AgentName,SecurityProfileIds, 2 as HierarchyLevel from Users where UserHierarchyGroupId = (
	SELECT ParentGroupId from Hierarchy_Group where HierarchyId = hId)
    AND find_in_set(SecurityProfileIds, spIds);

END

--- roll back added ....