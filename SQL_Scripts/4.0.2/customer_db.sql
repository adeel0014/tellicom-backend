--OMNI-22826 Added new table 'AIContextFeedback' to store customer feedback on AI-generated suggestions in chat and voice channels

CREATE TABLE AIContextFeedback (
  id INT NOT NULL AUTO_INCREMENT,
  contactId VARCHAR(255) NOT NULL,
  queueId VARCHAR(255) NOT NULL,
  feedbackType ENUM(
    'very_helpful',
    'somewhat_helpful',
    'not_helpful',
    'no_context_displayed'
  ) NOT NULL,
  userId VARCHAR(255) NOT NULL,
  channel ENUM('chat', 'voice') NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
);

-- OMNI-22827: Normalize AI context risk indicators — master table + FK on AIContextFlags

CREATE TABLE IF NOT EXISTS AIRiskIndicators (
  Id INT NOT NULL AUTO_INCREMENT,
  IndicatorName VARCHAR(255) NOT NULL,
  IndicatorCode VARCHAR(100) NOT NULL,
  CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (Id),
  UNIQUE KEY uniq_indicator_code (IndicatorCode)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO AIRiskIndicators (IndicatorName, IndicatorCode) VALUES
('Watch for Frustration','frustration'),
('Watch for Escalation','escalation'),
('Compliance Sensitive','compliance'),
('Repeat Contact','repeat'),
('Churn Risk','churn');

-- OMNI-22827 Added table 'AIContextFlags' to store context flags 
CREATE TABLE AIContextFlags (
  Id INT NOT NULL AUTO_INCREMENT,
  ContactId VARCHAR(255) NOT NULL,
  UserId VARCHAR(255) NOT NULL,
  Channel ENUM('CHAT', 'VOICE') NOT NULL,
  RiskIndicatorId INT NOT NULL,
  QueueId VARCHAR(255) NOT NULL,
  CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (Id),
  UNIQUE KEY uniq_ai_context_flag_contact_indicator (ContactId, RiskIndicatorId),
  KEY idx_contact_id (ContactId),
  CONSTRAINT fk_ai_context_flag_indicator
    FOREIGN KEY (RiskIndicatorId)
    REFERENCES AIRiskIndicators(Id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_0900_ai_ci;

-- OMNI-22825 Updated stored procedure 'AuditLogs' to include filtering based on QueueId and Channel for better tracking of AI context feedback and flags

DROP PROCEDURE IF EXISTS AuditLogs;

DELIMITER $$

CREATE DEFINER=`admin`@`%` PROCEDURE `AuditLogs`(
    IN pLimit      INT,
    IN pOffset     INT,
    IN pModule     VARCHAR(1000),
    IN pSubModule  VARCHAR(1000),
    IN pUserId     VARCHAR(1000),
    IN pEventType  VARCHAR(500),
    IN pStartDate  DATE,
    IN pEndDate    DATE
)
BEGIN
    DECLARE vSixMonthsAgo DATETIME DEFAULT DATE_ADD(NOW(), INTERVAL -6 MONTH);

    SELECT COUNT(*) AS RowCount
    FROM AuditLogs
    WHERE
        DateCreated >= vSixMonthsAgo
        AND (pModule    IS NULL OR FIND_IN_SET(Module, pModule) > 0)
        AND (pSubModule IS NULL OR FIND_IN_SET(COALESCE(SubModule, ''), pSubModule) > 0)
        AND (pUserId    IS NULL OR FIND_IN_SET(CreatedBy, pUserId) > 0)
        AND (pEventType IS NULL OR FIND_IN_SET(EventType, pEventType) > 0)
        AND (pStartDate IS NULL OR DATE(DateCreated) >= pStartDate)
        AND (pEndDate   IS NULL OR DATE(DateCreated) <= pEndDate);

    SELECT
        id,
        Module,
        COALESCE(SubModule, 'No Sub-module') AS SubModule,
        CreatedBy,
        Name,
        EventType,
        Reason,
        DateCreated
    FROM AuditLogs
    WHERE
        DateCreated >= vSixMonthsAgo
        AND (pModule    IS NULL OR FIND_IN_SET(Module, pModule) > 0)
        AND (pSubModule IS NULL OR FIND_IN_SET(COALESCE(SubModule, ''), pSubModule) > 0)
        AND (pUserId    IS NULL OR FIND_IN_SET(CreatedBy, pUserId) > 0)
        AND (pEventType IS NULL OR FIND_IN_SET(EventType, pEventType) > 0)
        AND (pStartDate IS NULL OR DATE(DateCreated) >= pStartDate)
        AND (pEndDate   IS NULL OR DATE(DateCreated) <= pEndDate)
    ORDER BY DateCreated DESC
    LIMIT pLimit OFFSET pOffset;

END$$

DELIMITER ;


-- AuditLogs store procedure end
ALTER TABLE `AuditLogs`
CHANGE COLUMN `TableName` `Module` VARCHAR(100) NOT NULL,
ADD COLUMN `SubModule` VARCHAR(100) NULL AFTER `Module`;
-- OMNI-22825 Added new table 'Admin_users' to store admin user details for better management of admin access and tracking of changes made by different admin users
CREATE TABLE`Admin_users` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `userid` VARCHAR(50) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE (`userid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- OMNI-22865 Added new columns 'DisplayName' and 'DropdownOptions' to 'CRM_Schema' table to support enhanced CRM field configurations

ALTER TABLE CRM_Schema
ADD COLUMN DisplayName VARCHAR(100) NULL AFTER Name,
ADD COLUMN DropdownOptions TEXT(20) NULL AFTER DataType;

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES 
('CrmLiteTabName', '0', 'System')

-- OMNI-fix/22933

ALTER TABLE Evaluations ADD COLUMN Channel VARCHAR(10) NULL;
 
 
-- Lambda Optimization: Adding indexes to improve query performance on Evaluations table
CREATE INDEX idx_evaluations_composite
ON Evaluations (AgentId, EvaluationPerformedDate, Channel, EvaluationFormId)


-- Script to change the name of the 'percentage' column to 'avg_score' in the Evaluation_Questions table
ALTER TABLE Evaluation_Questions
CHANGE COLUMN avg_score percentage DECIMAL(5,2) NULL DEFAULT NULL;
 
-- Script to add a new column 'score' to the Evaluation_Questions table
ALTER TABLE Evaluation_Questions
ADD COLUMN score DECIMAL(5,2) NULL DEFAULT NULL AFTER percentage;

--- OMNI-22826 Updated stored procedure 'crm_ReportAdmin_Sp' to dynamically include active CRM schema columns in the report output and to allow filtering by calling number for more granular reporting
DELIMITER $$

DROP PROCEDURE IF EXISTS `crm_ReportAdmin_Sp`$$

CREATE DEFINER=`admin`@`%` PROCEDURE `crm_ReportAdmin_Sp`(
  IN pStartDate DATETIME,
  IN pEndDate DATETIME,
  IN pInitiationMethod VARCHAR(65535),
  IN pCallingNumber VARCHAR(500)
)
BEGIN

  SET SESSION group_concat_max_len = 1000000;

  SELECT
    GROUP_CONCAT(DISTINCT CONCAT(
      'CASE WHEN CS.name = ''', CS.Name, ''' THEN CV.Value ELSE ''NA'' END AS `', REPLACE(CS.Name, ' ', ''), '`')
    ),
    GROUP_CONCAT(DISTINCT CONCAT('`', REPLACE(CS.Name, ' ', ''), '`'))
  INTO @vColumns, @groupb
  FROM CRM_Schema CS
  INNER JOIN CrmLite_V2 CV ON CS.Name = CV.Name
  WHERE CS.EnableDisable = 1;

  IF (@vColumns IS NOT NULL AND @vColumns <> '') AND (@groupb IS NOT NULL AND @groupb <> '')
  THEN

    IF pCallingNumber IS NULL OR pCallingNumber = ''
      THEN
        SET @vCallingNumber = ' AND 1 = 1 ';
      ELSE
        SET @vCallingNumber = CONCAT(' AND CD.DNIS = ''', pCallingNumber, '''');
    END IF;

    SET @vSQL = CONCAT(
      'SELECT Temp.* FROM (',
        'SELECT ',
          'CV.ContactId, ',
          'CV.CreateDate, ',
          'CD.Channel, ',
          'CD.InitiationMethod, ',
          'CD.InitiationTimestamp, ',
          'CD.DisconnectTimestamp, ',
          'CD.DisconnectTimestamp - CD.InitiationTimestamp AS Duration, ',
          'CD.ContactAddress, ',
          'CD.DNIS, ',
          @vColumns,
        ' FROM CRM_Schema CS ',
        'INNER JOIN CrmLite_V2 CV ON CS.Name = CV.Name ',
        'INNER JOIN Reporting_Call_Detail CD ON CV.ContactID = CD.ContactID ',
        'WHERE CS.EnableDisable = 1 ',
        'AND CV.CreateDate BETWEEN ''', pStartDate, ''' AND ''', pEndDate, ''' ',
        'AND FIND_IN_SET(CD.InitiationMethod, ''', pInitiationMethod, ''') ',
        @vCallingNumber,
      ') Temp ',
      'WHERE Temp.ContactId IS NOT NULL ',
      'GROUP BY ',
        'Temp.ContactId, ',
        'Temp.CreateDate, ',
        'Temp.Channel, ',
        'Temp.InitiationMethod, ',
        'Temp.InitiationTimestamp, ',
        'Temp.DisconnectTimestamp, ',
        'Temp.ContactAddress, ',
        'Temp.DNIS, ',
        @groupb,
      ' ORDER BY Temp.CreateDate DESC'
    );

    PREPARE stmt FROM @vSQL;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;

  ELSE
    SELECT 'No active CRM schema columns found.' AS Message;
  END IF;

END$$

DELIMITER ;