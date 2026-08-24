------------OMNI-19479------------------
CREATE TABLE RoutingProfile_Category (
    Id INT AUTO_INCREMENT PRIMARY KEY,
    CategoryId INT NOT NULL,
    RoutingProfileId VARCHAR(128) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
    CONSTRAINT FK_Category FOREIGN KEY (CategoryId) REFERENCES Category(CategoryId),
    CONSTRAINT FK_RoutingProfile FOREIGN KEY (RoutingProfileId) REFERENCES Routing_Profile(RoutingProfileId),
    INDEX idx_CategoryId (CategoryId),
    INDEX idx_RoutingProfileId (RoutingProfileId)
);

--- Added config for realtime chat analysis in admin configuration table
INSERT INTO `Admin_Configurations_V2` (`configName`,`value`, `role`) VALUES ('ChatSentimentAssociationId','0', 'System');

--- Created table for post contact summary
CREATE TABLE Post_Contact_Analytics (
  `ContactId` VARCHAR(45) NOT NULL,
  `InitialContactId` VARCHAR(45) NULL,
  `Channel` VARCHAR(15) NULL,
  `Summary` VARCHAR(2000) NULL,
  `CreatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ContactId`)
);

--====================feature/OMNI-19462  chat stats=====================--

ALTER TABLE Queue_Stats
    ADD COLUMN `Channel` VARCHAR(15) NOT NULL AFTER `QueueId`,
    DROP PRIMARY KEY,
    ADD PRIMARY KEY (`QueueId`, `Channel`),
    ADD COLUMN `AverageGreetingTimeAgent` INT NULL DEFAULT 0 AFTER `SLA20`,
    ADD COLUMN `AverageResolutionTime` INT NULL DEFAULT 0 AFTER `AverageGreetingTimeAgent`;

-- Remove rows without a channel
DELETE FROM Queue_Stats
WHERE channel IS NULL OR channel = '';

-- Add Queue_Stats_Realtime table
CREATE TABLE `Queue_Stats_Realtime` (
  `QueueId` VARCHAR(45) NOT NULL,
  `Channel` VARCHAR(15) NOT NULL,
  `AgentsAvailable` INT NULL DEFAULT 0,
  `ContactsInQueue` INT NULL DEFAULT 0,
  `AgentsOnline` INT NULL DEFAULT 0,
  `OldestContactAge` INT NULL DEFAULT 0,
  `AgentsNonProductive` INT NULL DEFAULT 0,
  `AgentsOnContact` INT NULL DEFAULT 0,
  `AgentsStaffed` INT NULL DEFAULT 0,
  `SlotsAvailable` INT NULL DEFAULT 0,
  `SlotsActive` INT NULL DEFAULT 0,
  PRIMARY KEY (`QueueId`, `Channel`));


--- Added column for screenRecording in Call_Detail and Reporting_Call_Detail table
ALTER TABLE `Call_Detail` ADD COLUMN `ScreenRecordingPath` VARCHAR(255) NULL DEFAULT NULL;
ALTER TABLE `Reporting_Call_Detail` ADD COLUMN `ScreenRecordingPath` VARCHAR(255) NULL DEFAULT NULL;

---==============OMNI-19457===============================


INSERT INTO `Admin_Configurations_V2` (`configName`,`value`, `role`) VALUES ('ScreenRecording','0', 'System');




---===============OMNI-19446=========================================
---insert trigger 

 DROP TRIGGER IF EXISTS `update_contact_data`;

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
        SubType = NEW.SubType,
        ScreenRecordingPath = NEW.ScreenRecordingPath
    WHERE ContactId = NEW.ContactId;
END//
DELIMITER ;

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
        SubType,
        ScreenRecordingPath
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
        NEW.SubType,
        NEW.ScreenRecordingPath
    );
END //

DELIMITER ;




-- This query modifies the `CreatedDate` and `UpdatedDate` columns in the `Category` table:
-- 1. `CreatedDate` is ensuring a timestamp is always recorded when a row is created.
-- 2. `UpdatedDate` is modified to automatically update to the current timestamp whenever the row is updated, while also allowing NULL values.

ALTER TABLE `Category`
MODIFY `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
MODIFY `UpdatedDate` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

-- This query modifies the `CreatedDate` and `UpdatedDate` columns in the `Wrapup_Codes` table:
-- 1. `CreatedDate` is ensuring a timestamp is always recorded when a row is created.
-- 2. `UpdatedDate` is modified to automatically update to the current timestamp whenever the row is updated, while also allowing NULL values.

ALTER TABLE `Wrapup_Codes`
MODIFY `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
MODIFY `UpdatedDate` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP;

-- migrating every combination of routing profile & category into table

insert into   RoutingProfile_Category(CategoryId,RoutingProfileId)
select categoryId,RoutingProfileId from  Category cross join    Routing_Profile

-- remove Pin functionality
ALTER TABLE Users DROP COLUMN Pin;
