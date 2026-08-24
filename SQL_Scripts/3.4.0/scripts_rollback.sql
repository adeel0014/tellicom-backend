
--- Delete the config for realtime chat analysis from admin configuration table
DELETE FROM `Admin_Configurations_V2` WHERE `configName` = 'ChatSentimentAssociationId';

DELETE FROM `Admin_Configurations_V2` WHERE `configName` = 'ScreenRecording';
----------OMNI-19462-----------------

-- Reversal for Queue_Stats Table
ALTER TABLE Queue_Stats
    DROP COLUMN `Channel`, 
    DROP PRIMARY KEY,     
    ADD PRIMARY KEY (`QueueId`); 



------


-- Reversal for Call_Detail table
ALTER TABLE Call_Detail DROP COLUMN ScreenRecordingPath;

-- Reversal for Reporting_Call_Detail table
ALTER TABLE Reporting_Call_Detail DROP COLUMN ScreenRecordingPath;

 DROP TRIGGER IF EXISTS `update_contact_data`;
---
DELIMITER //
CREATE DEFINER=`admin`@`%` TRIGGER `update_contact_data`
AFTER UPDATE ON `Call_Detail`
FOR EACH ROW

BEGIN
    UPDATE Reporting_Call_Detail
    SET
        ContactAddress = NEW.ContactAddress,
        NextContactId = NEW.NextContactId,
        PreviousContactId = NEW.PreviousContactId,
        Channel = NEW.Channel,
        Attributes = NEW.Attributes,
        InitiationTimestamp = NEW.InitiationTimestamp,
        InitiationMethod = NEW.InitiationMethod,
        InitialContactId = NEW.InitialContactId,
        DisconnectTimestamp = NEW.DisconnectTimestamp,
        LastUpdateTimestamp = NEW.LastUpdateTimestamp,
        CustomerHoldDuration = NEW.CustomerHoldDuration,
        ConnectedToAgentTimestamp = NEW.ConnectedToAgentTimestamp,
        AgentInteractionDuration = NEW.AgentInteractionDuration,
        NumberOfHolds = NEW.NumberOfHolds,
        LongestHoldDuration = NEW.LongestHoldDuration,
        RoutingProfileName = NEW.RoutingProfileName,
        AgentConnectionAttempts = NEW.AgentConnectionAttempts,
        ConnectedToSystemTimestamp = NEW.ConnectedToSystemTimestamp,
        MediaStream = NEW.MediaStream,
        InstanceARN = NEW.InstanceARN,
        QueueName = NEW.QueueName,
        EnqueueTime = NEW.EnqueueTime,
        DequeueTime = NEW.DequeueTime,
        QueueDuration = NEW.QueueDuration,
        QueueId = NEW.QueueId,
        UserId = NEW.UserId,
        Feedback = NEW.Feedback,
        RecordingId = NEW.RecordingId,
        UserHierarchy = NEW.UserHierarchy,
        CallType = NEW.CallType,
        DNIS = NEW.DNIS,
        ACW = NEW.ACW,
        FacebookId = NEW.FacebookId,
        DisconnectReason = NEW.DisconnectReason,
        ThreadId = NEW.ThreadId,
        OrganizationId = NEW.OrganizationId,
        CampaignId = NEW.CampaignId,
        ContactChannel = NEW.ContactChannel,
        SubType = NEW.SubType
    WHERE ContactId = NEW.ContactId;
END


--====================OMNI-19447==========================
---- insert trigger

 DROP TRIGGER IF EXISTS `insert_contact_data`;
DELIMITER //
CREATE DEFINER=`admin`@`%` TRIGGER `insert_contact_data`
AFTER INSERT ON `Call_Detail`
FOR EACH ROW
BEGIN
    INSERT INTO Reporting_Call_Detail (
        ContactId,
        ContactAddress,
        NextContactId,
        PreviousContactId,
        Channel,
        Attributes,
        InitiationTimestamp,
        InitiationMethod,
        InitialContactId,
        DisconnectTimestamp,
        LastUpdateTimestamp,
        CustomerHoldDuration,
        ConnectedToAgentTimestamp,
        AgentInteractionDuration,
        NumberOfHolds,
        LongestHoldDuration,
        RoutingProfileName,
        AgentConnectionAttempts,
        ConnectedToSystemTimestamp,
        MediaStream,
        InstanceARN,
        QueueName,
        EnqueueTime,
        DequeueTime,
        QueueDuration,
        QueueId,
        UserId,
        Feedback,
        RecordingId,
        UserHierarchy,
        CallType,
        DNIS,
        ACW,
        FacebookId,
        DisconnectReason,
        ThreadId,
        OrganizationId,
        CampaignId,
        ContactChannel,
        SubType

    )
    VALUES (
        NEW.ContactId,
        NEW.ContactAddress,
        NEW.NextContactId,
        NEW.PreviousContactId,
        NEW.Channel,
        NEW.Attributes,
        NEW.InitiationTimestamp,
        NEW.InitiationMethod,
        NEW.InitialContactId,
        NEW.DisconnectTimestamp,
        NEW.LastUpdateTimestamp,
        NEW.CustomerHoldDuration,
        NEW.ConnectedToAgentTimestamp,
        NEW.AgentInteractionDuration,
        NEW.NumberOfHolds,
        NEW.LongestHoldDuration,
        NEW.RoutingProfileName,
        NEW.AgentConnectionAttempts,
        NEW.ConnectedToSystemTimestamp,
        NEW.MediaStream,
        NEW.InstanceARN,
        NEW.QueueName,
        NEW.EnqueueTime,
        NEW.DequeueTime,
        NEW.QueueDuration,
        NEW.QueueId,
        NEW.UserId,
        NEW.Feedback,
        NEW.RecordingId,
        NEW.UserHierarchy,
        NEW.CallType,
        NEW.DNIS,
        NEW.ACW,
        NEW.FacebookId,
        NEW.DisconnectReason,
        NEW.ThreadId,
        NEW.OrganizationId,
        NEW.CampaignId,
        NEW.ContactChannel,
        NEW.SubType

    );
END

-- Add Pin functionality
ALTER TABLE Users ADD COLUMN Pin VARCHAR(255) NULL DEFAULT NULL;

--SQL Revert script for chat stat widget
-- Drop the new columns
ALTER TABLE Queue_Stats
    DROP COLUMN `Channel`,
    DROP COLUMN `AverageGreetingTimeAgent`,
    DROP COLUMN `AverageResolutionTime`;

-- Restore the original primary key (assuming it was just on `QueueId`)
ALTER TABLE Queue_Stats
    DROP PRIMARY KEY,
    ADD PRIMARY KEY (`QueueId`);

-- Revert changes to the `Category` table.
ALTER TABLE `Category`
MODIFY `CreatedDate` datetime NULL DEFAULT NULL,
MODIFY `UpdatedDate` datetime NULL DEFAULT NULL;

-- Revert changes to the `Wrapup_Codes` table.
ALTER TABLE `Wrapup_Codes`
MODIFY `CreatedDate` datetime NULL DEFAULT NULL,
MODIFY `UpdatedDate` datetime NULL DEFAULT NULL;