-- SCRIPT FOR CREATE COLUMN of SendType in Email_Activity
ALTER TABLE Email_Activity
ADD COLUMN `SendType` VARCHAR(45) NULL DEFAULT NULL AFTER `OutlookMessageID`;

-- OMNI-19103 Call Subtype
alter table Call_Detail  add column SubType varchar(50) default null;
alter table Reporting_Call_Detail  add column SubType varchar(50) default null;
-- OMNI-19104 Call Subtype => TRIGGER TO insert data in reporting_call_detail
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
END //

DELIMITER ;


--OMNI-19104 TRIGGER to update data in reporting_call_detail table
----Drop trigger before creating new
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
        SubType = NEW.SubType 
    WHERE ContactId = NEW.ContactId;
END //

DELIMITER ;


 -- Post Contact Summary
ALTER TABLE PostContactSentiment ADD COLUMN Summary VARCHAR(2500) DEFAULT NULL;
ALTER TABLE PostContactSentiment DROP FOREIGN KEY `fk_ContactId`;
INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('ContactSummarization', '0', 'System');

 --- OMNI-19193 Manual Sync---
CREATE TABLE `Connect_Resources` (
   `Id` int NOT NULL AUTO_INCREMENT,
   `Name` varchar(100) COLLATE latin1_swedish_ci NOT NULL,
   `Total` int DEFAULT NULL,
   `Synced` int DEFAULT NULL,
   `SyncStatus` varchar(45) COLLATE latin1_bin DEFAULT NULL,
   `SyncedBy` varchar(255) DEFAULT NULL,
   `SyncStartedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
   `SyncEndedAt` timestamp NULL DEFAULT NULL,
   `SyncDuration` INT DEFAULT NULL,
   PRIMARY KEY (`Id`),
   UNIQUE KEY `Name` (`Name`),
   UNIQUE KEY `Id` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

ALTER TABLE Hours_Of_Operation ADD COLUMN `LastModifiedTime` timestamp NULL DEFAULT NULL;
ALTER TABLE QuickConnect MODIFY COLUMN LastModifiedTime timestamp NULL DEFAULT NULL;
DELETE FROM Admin_Configurations_V2 WHERE configName='resourcesSyncedAt';

--- updated Store Procedure for CRM report 

Drop procedure crm_ReportAdmin_Sp;


DELIMITER $$

CREATE DEFINER=`admin`@`%` PROCEDURE `crm_ReportAdmin_Sp`(
IN pStartDate datetime,
IN pEndDate datetime,
IN pInitiationMethod VARCHAR(65535),
IN pCallingNumber VARCHAR(500)
)
Begin
DECLARE vSQL VARCHAR(65535);
DECLARE groupb VARCHAR(65535);
DECLARE vCallingNumber VARCHAR(500);
SELECT
GROUP_CONCAT(DISTINCT CONCAT(
  '
  CASE WHEN CS.name = ''', CS.Name , ''' THEN CV.Value ELSE ''NA'' END
  AS ', Replace(CS.Name,' ',''))
),
GROUP_CONCAT(DISTINCT CONCAT(REPLACE(CS.Name,' ','')))
INTO @vSQL, @groupb
FROM CRM_Schema CS
INNER Join CrmLite_V2 CV on CS.Name = CV.Name
Where CS.EnableDisable = 1
  and CV.CreateDate Between pStartDate and pEndDate;
 
#Select @vSQL;
#Select replace(@wherec,',',''); 
 IF (@vSQL is not null and @vSQL <> '') and (@groupb is not null and @groupb <> '')
 
 Then
 IF pCallingNumber = '' or pCallingNumber is null
  then
     set @vCallingNumber = ' and 1 = 1 ';
 else
     set @vCallingNumber = Concat(' and CD.DNIS = ', vCallingNumber);
 End if;
 
#select @vCallingNumber;
 
SET @vSQL = CONCAT('SELECT Temp.*
    FROM
    (
    SELECT CV.ContactId, 
		   CV.CreateDate, 
           CD.Channel,
           CD.InitiationMethod,
           CD.InitiationTimestamp,
           CD.DisconnectTimestamp,
           CD.DisconnectTimestamp - CD.InitiationTimestamp AS Duration,
           CD.ContactAddress,
           CD.DNIS,
           ', @vSQL, 
  ' FROM CRM_Schema CS Inner Join CrmLite_V2 CV on CS.Name = CV.Name
    Inner Join Reporting_Call_Detail CD on CV.ContactID = CD.ContactID
    Where CS.EnableDisable = 1
      and CV.CreateDate Between ''', pStartDate ,''' and ''', pEndDate ,
  ''' and find_in_set(CD.InitiationMethod, ''', pInitiationMethod, ''')
      ' , @vCallingNumber , '
  ) Temp
    Where 1 = 1
      and Temp.ContactId is not null
    GROUP BY 
			Temp.ContactId,
            Temp.CreateDate,
            Temp.Channel,
            Temp.InitiationMethod,
            Temp.InitiationTimestamp,
            Temp.DisconnectTimestamp,
            Temp.ContactAddress,
            Temp.DNIS, ', @groupb , 
	' Order By 
			Temp.CreateDate Desc');
#SELECT @vSQL;
 
PREPARE stmt FROM @vSQL;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

END iF;

End$$

DELIMITER ;