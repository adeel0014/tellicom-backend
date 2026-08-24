-- OMNI-20571
INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES 
  ('AgentCasesList', '0', 'System'),
  ('SupervisorCasesList', '0', 'System');


-- OMNI-20606

  CREATE TABLE Agent_Evaluation_Stats (
    AgentId VARCHAR(36) NOT NULL,
    EvaluationFormId VARCHAR(36) NOT NULL,
    EvaluationFormTitle VARCHAR(250),
    AvgEvaluationScore DECIMAL(10,2),
    AvgWeightedEvaluationScore DECIMAL(10,2),
    AutomaticFailPercent DECIMAL(10,2),
    EvaluationsPerformed INT,
    PRIMARY KEY (AgentId, EvaluationFormId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- OMNI-20645

ALTER TABLE Reporting_Call_Detail
ADD COLUMN RoutingProfileId VARCHAR(128) DEFAULT NULL;

-- OMNI-20645
ALTER TABLE Call_Detail
ADD COLUMN RoutingProfileId VARCHAR(128) DEFAULT NULL;


-- OMNI-20607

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
        ScreenRecordingPath = NEW.ScreenRecordingPath
    WHERE ContactId = NEW.ContactId;
END//
DELIMITER ;


-- OMNI-20607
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
        NEW.ScreenRecordingPath
    );
END //
DELIMITER ;
