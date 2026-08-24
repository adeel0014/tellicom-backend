
--Rollback for Agent_Stats Table Creation

DROP TABLE IF EXISTS `Agent_Stats`;


--Rollback for Adding ParticipantRole Column in Sentiment Table

ALTER TABLE `Sentiment` DROP COLUMN `ParticipantRole`;


--Rollback for Index Creation on Call_Detail Table

DROP INDEX `idx_initiation_method` ON `Call_Detail`;
DROP INDEX `idx_initiation_timestamp` ON `Call_Detail`;
DROP INDEX `idx_channel` ON `Call_Detail`;
DROP INDEX `idx_queue_name` ON `Call_Detail`;


 --Rollback for Adding RoutingProfileId Column in User_Event_Detail_Realtime Table

ALTER TABLE `User_Event_Detail_Realtime` DROP COLUMN `RoutingProfileId`;



--Rollback for Stored Procedure getSupervisorRoutingProfiles

DROP PROCEDURE IF EXISTS `getSupervisorRoutingProfiles`;
