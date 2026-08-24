DELETE FROM Admin_Configurations_V2
WHERE configName = 'ProductFeedback';



ALTER TABLE UserAccounts.Master_Configuration
DROP COLUMN ProductFeedback;

------------------- OMNI-23201 -------------------

DELETE FROM Omningage.Admin_Configurations_V2
WHERE configName = 'GroupChat';

------------------- OMNI-23201 -------------------

ALTER TABLE ChatParticipants
DROP COLUMN IsDeleted;

------------------- OMNI-23201 -------------------

ALTER TABLE Chats
DROP COLUMN IsGroup,
DROP COLUMN GroupName,
DROP COLUMN CreatedBy;

------------------- OMNI-23201 -------------------

ALTER TABLE Messages
MODIFY COLUMN MessageType 
ENUM('text', 'reaction', 'reply')
NOT NULL DEFAULT 'text';

                --OMNI-23330--
DELETE pa FROM Permission_Associations pa
INNER JOIN Permissions p ON pa.PermissionId = p.Id
WHERE p.Name = 'REALTIME_SUMMARIZATION_ACCESS';

DELETE FROM Permissions
WHERE Name = 'REALTIME_SUMMARIZATION_ACCESS';

-- Remove the new application configuration toggles
DELETE FROM Admin_Configurations_V2
WHERE configName IN ('PostContactSummarization', 'RealtimeSummarization');