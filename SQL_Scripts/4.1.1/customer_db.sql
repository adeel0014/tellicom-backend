-----------------------------------------------
-- Description: This script adds a new value for 'ProductFeedback' in the 'Admin_Configurations_V2' table.

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES ('ProductFeedback', '0', 'System');

---------crm form queues table--------


CREATE TABLE Crm_Form_Queues (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    crm_form_id INT NOT NULL,
    queue_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP 
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE KEY uq_form_queue (crm_form_id, queue_id),
    INDEX idx_queue_id (queue_id),
    INDEX idx_crm_form_id (crm_form_id),

    CONSTRAINT fk_crm_form 
        FOREIGN KEY (crm_form_id) 
        REFERENCES CRM_Form(id) 
        ON DELETE CASCADE

) ENGINE=InnoDB 
DEFAULT CHARSET=utf8mb4 
COLLATE=utf8mb4_unicode_ci;

------------------- OMNI-23201 -------------------

INSERT INTO Omningage.Admin_Configurations_V2 (configName, value, role)
VALUES 
('GroupChat', '0', 'System');

------------------- OMNI-23201 -------------------

ALTER TABLE Chats
ADD COLUMN IsGroup TINYINT(1) NOT NULL DEFAULT 0,
ADD COLUMN GroupName VARCHAR(50) NULL,
ADD COLUMN CreatedBy VARCHAR(36) NULL;

------------------- OMNI-23201 -------------------

ALTER TABLE Messages
MODIFY COLUMN MessageType 
ENUM('text', 'reaction', 'reply', 'event')
NOT NULL DEFAULT 'text';

------------------- OMNI-23201 -------------------

ALTER TABLE ChatParticipants
ADD COLUMN IsDeleted TINYINT(1) NOT NULL DEFAULT 0;
------------------------------------------------

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES 
    ('AIContextAccess', '0', 'System'),
    ('QueueBasedAIContextAccess', '0', 'System'),
    ('AgentBasedAIContextAccess', '0', 'System');


    ---------------------------------------------
    INSERT INTO Permissions (Id, Name, Description)
VALUES (
    UUID(),
    'AI_CONTEXT_ACCESS',
    'Allows access to AI context features'
);
--------------feature omni 23153 --------------

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES 
    ('ChatWisdomEnabled', '0', 'System'),
    ('EmailWisdomEnabled', '0', 'System');



---------store procedure for omni 23143 ---------

CREATE DEFINER=`admin`@`%` PROCEDURE `crm_ReportAdmin_Sp`(
IN pStartDate datetime,
IN pEndDate datetime,
IN pInitiationMethod VARCHAR(65535),
IN pCallingNumber VARCHAR(500),
IN pFormId VARCHAR(500),
IN pUserId VARCHAR(5000),
IN pQueueId VARCHAR(5000)
)
BEGIN
DECLARE vSQL LONGTEXT;
DECLARE vCallingNumber VARCHAR(500);
DECLARE vInitiationFilter VARCHAR(1000);
DECLARE vFormFilter VARCHAR(1000);
DECLARE vUserFilter VARCHAR(5000);
DECLARE vQueueFilter VARCHAR(5000);

IF pCallingNumber = '' OR pCallingNumber IS NULL THEN
    SET vCallingNumber = ' AND 1 = 1 ';
ELSE
    SET vCallingNumber = CONCAT(' AND CD.DNIS = "', pCallingNumber, '"');
END IF;

IF pInitiationMethod IS NULL OR pInitiationMethod = '' THEN
    SET vInitiationFilter = ' AND 1 = 1 ';
ELSE
    SET vInitiationFilter = CONCAT(' AND FIND_IN_SET(CD.InitiationMethod, "', pInitiationMethod, '")');
END IF;

IF pFormId IS NULL OR pFormId = '' THEN
    SET vFormFilter = ' AND 1 = 1 ';
ELSE
    SET vFormFilter = CONCAT(' AND CRM.form_id = "', pFormId, '"');
END IF;

IF pUserId IS NULL OR pUserId = '' THEN
    SET vUserFilter = ' AND 1 = 1 ';
ELSE
    SET vUserFilter = CONCAT(' AND FIND_IN_SET(CD.UserId, "', pUserId, '")');
END IF;

IF pQueueId IS NULL OR pQueueId = '' THEN
    SET vQueueFilter = ' AND 1 = 1 ';
ELSE
    SET vQueueFilter = CONCAT(' AND FIND_IN_SET(CRM.queue_id, "', pQueueId, '")');
END IF;

SET @sql = CONCAT(
    'SELECT ',
        'CRM.contact_id AS ContactId, ',
        'CRM.created_date AS CreateDate, ',
        'COALESCE(CD.Channel, "NA") AS Channel, ',
        'COALESCE(CD.InitiationMethod, "NA") AS InitiationMethod, ',
        'CD.InitiationTimestamp, ',
        'CD.DisconnectTimestamp, ',
        'COALESCE(TIMESTAMPDIFF(SECOND, CD.InitiationTimestamp, CD.DisconnectTimestamp), 0) AS Duration, ',
        'COALESCE(CD.ContactAddress, "NA") AS ContactAddress, ',
        'COALESCE(CD.DNIS, "NA") AS DNIS, ',
        'CRM.data AS CRMData ',
    'FROM CRM_Data CRM ',
    'LEFT JOIN Reporting_Call_Detail CD ON CRM.contact_id = CD.ContactID ',
    'LEFT JOIN CRM_Form CF ON CRM.form_id = CF.id ',
    'WHERE CRM.created_date BETWEEN "', pStartDate, '" AND "', pEndDate, '" ',
        'AND (CF.is_active = 1 OR CF.is_active IS NULL) ',
        'AND (CF.is_deleted = 0 OR CF.is_deleted IS NULL) ',
        vCallingNumber,
        vInitiationFilter,
        vFormFilter,
        vUserFilter,
        vQueueFilter,
    ' ORDER BY CRM.created_date DESC'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
END
-----------omni23189----------
ALTER TABLE CRM_Data
ADD COLUMN queue_id VARCHAR(255) NOT NULL
AFTER contact_id;

------------------------------------------

ALTER TABLE CRM_Data DROP INDEX contact_id;
ALTER TABLE CRM_Data ADD UNIQUE KEY uq_contact_form (contact_id, form_id);


---------omni 21544----------

ALTER TABLE Messages
ADD COLUMN attachmentkey VARCHAR(255) DEFAULT NULL
AFTER ReplyToMessageId;


ALTER TABLE Messages
ADD COLUMN attachmentSize VARCHAR(15) DEFAULT NULL
AFTER attachmentkey;

                --OMNI-23330--
INSERT INTO Permissions (Id, Name, Description)
VALUES (
    UUID(),
    'REALTIME_SUMMARIZATION_ACCESS',
    'Allows access to real-time summarization'
);

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES
    ('PostContactSummarization', '0', 'System'),
    ('RealtimeSummarization', '0', 'System');



------------omni23419----------------
    ALTER TABLE Evaluations
ADD COLUMN CreatedBy VARCHAR(256) NULL,
ADD COLUMN EvaluationStartTime DATETIME NULL;

ALTER TABLE Evaluation_Sections
ADD COLUMN ParentRefID VARCHAR(45) NULL;

ALTER TABLE Evaluation_Questions
ADD COLUMN answer_ref_ids TEXT NULL;