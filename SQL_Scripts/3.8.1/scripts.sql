
-- story no OMNI 21319 
 
 CREATE TABLE `Chats` (
  `ChatId` varchar(255) NOT NULL,
  `LastMessageTimestamp` datetime(6) NOT NULL,
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`ChatId`),
  KEY `idx_recent_chats` (`LastMessageTimestamp` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci


CREATE TABLE `ChatParticipants` (
  `ChatId` varchar(255) NOT NULL,
  `UserId` varchar(36) NOT NULL,
  `LastReadTimestamp` datetime(6) DEFAULT NULL,
  `UnreadCount` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`ChatId`,`UserId`),
  KEY `idx_user_recent` (`UserId`,`LastReadTimestamp`),
  CONSTRAINT `ChatParticipants_ibfk_1` FOREIGN KEY (`ChatId`) REFERENCES `Chats` (`ChatId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
 
 

-- story no OMNI 21065 
INSERT INTO DashboardDesign 
  (Name, Description, Type, TemplateId, CreatedOn, CreatedBy, UpdatedOn, UpdatedBy, SecurityProfileId)
VALUES
  ('Agent Evaluation Dashboard', 'Predefined evaluation dashboard for agents', 'evaluation', NULL, NOW(), NULL, NOW(), NULL, 'agent');

-- Insert Supervisor Evaluation Dashboard
INSERT INTO DashboardDesign 
  (Name, Description, Type, TemplateId, CreatedOn, CreatedBy, UpdatedOn, UpdatedBy, SecurityProfileId)
VALUES
  ('Supervisor Evaluation Dashboard', 'Predefined evaluation dashboard for supervisors', 'evaluation', NULL, NOW(), NULL, NOW(), NULL, 'supervisor');



-- sections

  CREATE TABLE Evaluation_Sections (
    evaluation_id VARCHAR(45) NOT NULL,
    section_id VARCHAR(45) NOT NULL,
    evaluation_form_id VARCHAR(45) NOT NULL,
    title VARCHAR(128) NOT NULL,
    evaluation_date DATETIME NOT NULL,
    avg_score DECIMAL(5,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (evaluation_id, section_id),
    INDEX idx_eval_sections_date (evaluation_date),
    INDEX idx_eval_sections_form (evaluation_form_id),
    FOREIGN KEY (evaluation_id) REFERENCES Evaluations (EvaluationId)
);

-- Questions 
CREATE TABLE Evaluation_Questions (
    evaluation_id VARCHAR(45) NOT NULL,
    question_id VARCHAR(45) NOT NULL,
    section_id VARCHAR(45) NOT NULL,
    evaluation_form_id VARCHAR(45) NOT NULL,
    question_text VARCHAR(350) NOT NULL,
    evaluation_date DATETIME NOT NULL,
    avg_score DECIMAL(5,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (evaluation_id, question_id),
    INDEX idx_eval_questions_date (evaluation_date),
    INDEX idx_eval_questions_form (evaluation_form_id),
    INDEX idx_eval_questions_section (section_id),
    FOREIGN KEY (evaluation_id) REFERENCES Evaluations (EvaluationId)

);

-- widgets added 
INSERT INTO DashboardWidget (Name) 
VALUES
('evaluation-performance'),
('channel-based-evaluations'),
('Avg-Evaluation-Score-vs-Customer-Sentiment'),
('contact-wise-evaluation'),
('evaluation-scorecard'),
('evaluation-performance'),
('performance-highlights'),
('total-contacts-handled-vs-evaluations-performed'),
('channel-based-evaluations'),
('agent-wise-evaluations'),
('evaluation-scorecard'),
('evaluation-source-comparison');

-- RealtimeTeamReport  sp


DELIMITER $$
 
CREATE DEFINER=`admin`@`%` PROCEDURE `RealtimeTeamReport`(IN pUserId CHAR(36))
BEGIN
    DECLARE hId VARCHAR(255);
    DECLARE spIds TEXT;
 
    -- Step 1: Get hierarchy group of the user (type matches UserId; LIMIT for safety)
    SELECT UserHierarchyGroupId
      INTO hId
      FROM Users
     WHERE UserId = pUserId
       AND isDeleted = 0
     LIMIT 1;
 
    -- Step 2: Get supervisor SecurityProfileIds (DISTINCT avoids duplicates)
    SELECT GROUP_CONCAT(DISTINCT SecurityProfileId)
      INTO spIds
      FROM SecurityProfileMappings
     WHERE OmningageRole = 'Supervisor';
 
    -- Step 3: CTE for users and final result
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
               LIMIT 1
          )
      AND (
          -- overlap between bu.SecurityProfileIds CSV and spIds CSV
          CONCAT(',', spIds, ',')
          REGEXP CONCAT(',(', REPLACE(bu.SecurityProfileIds, ',', '|'), '),')
      );
 
END$$
 
DELIMITER ;
 ----storedd procedure ....



-- OMNI -21790---------

 CREATE TABLE `Messages` (
  `MessageId` varchar(36) NOT NULL,
  `ChatId` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  `SenderId` varchar(50) DEFAULT NULL,
  `RecieverId` varchar(50) DEFAULT NULL,
  `MessageStatus` varchar(50) DEFAULT NULL,
  `MessageText` text,
  `MessageType` enum('text','reaction','reply') NOT NULL DEFAULT 'text',
  `ReplyToMessageId` varchar(36) DEFAULT NULL,
  `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `UpdatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`MessageId`),
  KEY `idx_chat_recent` (`ChatId`,`CreatedAt`),
  KEY `idx_reply_thread` (`ReplyToMessageId`),
  CONSTRAINT `Messages_ibfk_1` FOREIGN KEY (`ChatId`) REFERENCES `Chats` (`ChatId`),
  CONSTRAINT `Messages_ibfk_2` FOREIGN KEY (`ReplyToMessageId`) REFERENCES `Messages` (`MessageId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci


----  widgets and dashboard 



INSERT INTO DashboardDesign 
  (Name, Description, Type, TemplateId, CreatedOn, CreatedBy, UpdatedOn, UpdatedBy, SecurityProfileId)
VALUES
  ('AI-Suggestion-Dashboard', 'AI BASED DASHBOARD', 'AI-Suggestion', NULL, NOW(), NULL, NOW(), NULL, 'supervisor');





INSERT INTO DashboardWidget (Name) 
VALUES
('Suggestions-Used'),
('Suggestions-Edited'),
('Helpful-Suggestions'),
('Not-Helpful-Suggestions'),
('Suggestions-Used vs Suggestions-Edited'),
('Helpful-Suggestions vs Not-Helpful-Suggestions'),
('Suggestions-Used (Trend by Day)');




---  email configs


INSERT INTO Admin_Configurations_V2 (configName, value, role)

VALUES

-- Omningage Email Service toggle

('OmniEmail', '0', 'System'),
 
-- Amazon Connect Email Service toggle

('AmazonConnectEmail', '0', 'System'),
 
ALTER TABLE Email_Config

ADD COLUMN DraftLimit INT DEFAULT 720;

--user Accounts-- database


ALTER TABLE Master_Configuration
ADD COLUMN OmniManagedAiApi TINYINT(1) DEFAULT 0,
ADD COLUMN SubscriptionType VARCHAR(230) DEFAULT NULL;



CREATE TABLE `LLMConfiguration` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `AWSCustomerID` VARCHAR(255) DEFAULT NULL,
  `ApiKey` VARCHAR(230) DEFAULT NULL,
  `TokenLimit` VARCHAR(50) DEFAULT NULL,
  `ContextStorage` VARCHAR(50) DEFAULT NULL,
  `ModelName` VARCHAR(60) DEFAULT NULL,
  `MaxTokens` VARCHAR(50) DEFAULT NULL,
  `Status` ENUM('inactive','active','revoked') DEFAULT NULL,
  `OmniManaged` TINYINT(1) DEFAULT '1', -- 0 = Not Omni Managed, 1 = Omni Managed
  `CreatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `Instructions` TEXT,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ApiKey` (`ApiKey`),
  KEY `AWSCustomerID` (`AWSCustomerID`),
  CONSTRAINT `LLMConfiguration_ibfk_1` FOREIGN KEY (`AWSCustomerID`) REFERENCES `OmniCustomerDetails` (`AWSCustomerID`)
) 
ENGINE=InnoDB 
AUTO_INCREMENT=3 
DEFAULT CHARSET=utf8mb4 
COLLATE=utf8mb4_0900_ai_ci;





--user Accounts-- database

 ALTER TABLE Master_Configuration
ADD COLUMN AISuggestion TINYINT(1) DEFAULT 0,
ADD COLUMN OmniManagedAiApi TINYINT(1) DEFAULT 0,
ADD COLUMN SubscriptionType VARCHAR(230) DEFAULT NULL;




CREATE TABLE KnowledgeBaseFiles (
    Id INT AUTO_INCREMENT PRIMARY KEY,
    UserId VARCHAR(50) NOT NULL,
    CustomerId VARCHAR(255) DEFAULT NULL,
    Name VARCHAR(255) NOT NULL,
    Url VARCHAR(1024) NOT NULL,
    MimeType VARCHAR(100) NOT NULL,
    FileSize BIGINT UNSIGNED DEFAULT NULL,
    CreatedAt DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UpdatedAt DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    CONSTRAINT fk_knowledgebasefiles_userid
        FOREIGN KEY (UserId) REFERENCES `Users`(`UserId`)
    

) ENGINE=InnoDB DEFAULT CHARSET=latin1;



CREATE TABLE `AISuggestions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `userId` varchar(50) NOT NULL,
  `contactId` varchar(50) DEFAULT NULL,
  `helpFull` tinyint(1) DEFAULT NULL,
  `notHelpFull` tinyint(1) DEFAULT NULL,
  `confidenceLevel` varchar(50) DEFAULT NULL,
  `isEdited` tinyint(1) DEFAULT NULL,
  `createdAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `suggestionId` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `userId` (`userId`),
  CONSTRAINT `AISuggestions_ibfk_1` FOREIGN KEY (`userId`) REFERENCES `Users` (`UserId`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=latin1




--user Accounts-- database

CREATE TABLE `LLMTokenConsumption` (
  `id` int NOT NULL AUTO_INCREMENT,
  `llmConfigId` int NOT NULL,
  `customerId` varchar(60) DEFAULT NULL,
  `promptTokenCount` int DEFAULT '0',
  `candidatesTokenCount` int DEFAULT '0',
  `totalTokenCount` int DEFAULT '0',
  `OmniManaged` tinyint(1) DEFAULT '1',
  `createdAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_llmConfig` (`llmConfigId`),
  CONSTRAINT `fk_llmConfig` FOREIGN KEY (`llmConfigId`) REFERENCES `LLMConfiguration` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=49 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES 
('AISuggestion', '1', 'System'),
('OmniManagedAiApi', '1', 'System');


--- table altered triggers updated 


ALTER TABLE Call_Detail 
ADD COLUMN EmailSubject TEXT DEFAULT NULL;

ALTER TABLE Reporting_Call_Detail 
ADD COLUMN EmailSubject TEXT DEFAULT NULL;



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
        RoutingProfileId = NEW.RoutingProfileId,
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
        ScreenRecordingPath = NEW.ScreenRecordingPath,
		EmailSubject=NEW.EmailSubject
    WHERE ContactId = NEW.ContactId;
END//
DELIMITER ;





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
        RoutingProfileId,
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
        ScreenRecordingPath,
		EmailSubject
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
        NEW.RoutingProfileId,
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
        NEW.ScreenRecordingPath,
		NEW.EmailSubject
    );
END //
DELIMITER ;

--- DB scripts for storing connect Email metadata  ---

ALTER TABLE Call_Detail 
ADD COLUMN EmailMetadata TEXT DEFAULT NULL;

ALTER TABLE Reporting_Call_Detail 
ADD COLUMN EmailMetadata TEXT DEFAULT NULL;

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
        RoutingProfileId = NEW.RoutingProfileId,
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
        ScreenRecordingPath = NEW.ScreenRecordingPath,
		EmailSubject=NEW.EmailSubject,
        EmailMetadata=NEW.EmailMetadata
    WHERE ContactId = NEW.ContactId;
END//
DELIMITER ;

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
        RoutingProfileId,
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
        ScreenRecordingPath,
		EmailSubject,
        EmailMetadata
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
        NEW.RoutingProfileId,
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
        NEW.ScreenRecordingPath,
		NEW.EmailSubject,
        NEW.EmailMetadata
    );
END //
DELIMITER ;

--- OMNI-21967 update column types for attachments & attributes in Email_Activity ---

ALTER TABLE Email_Activity
CHANGE COLUMN `AttachmentsUrl` `AttachmentsUrl` TEXT CHARACTER SET 'utf8mb4' COLLATE 'utf8mb4_unicode_ci' NULL DEFAULT NULL;

ALTER TABLE Email_Activity 
CHANGE COLUMN `InlineAttachmentKeys` `InlineAttachmentKeys` TEXT CHARACTER SET 'utf8mb4' COLLATE 'utf8mb4_unicode_ci' NULL DEFAULT NULL;

ALTER TABLE Email_Activity 
CHANGE COLUMN `Attributes` `Attributes` LONGTEXT CHARACTER SET 'utf8mb4' COLLATE 'utf8mb4_unicode_ci' NULL DEFAULT NULL ;