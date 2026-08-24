CREATE DEFINER=`admin`@`%` PROCEDURE `crm_ReportAdmin_Sp`(
IN pStartDate datetime,
IN pEndDate datetime,
IN pInitiationMethod VARCHAR(65535),
IN pCallingNumber VARCHAR(500),
IN pFormId VARCHAR(500),
IN pAgentName VARCHAR(1000),
IN pQueueName VARCHAR(1000)
)
BEGIN
DECLARE vSQL LONGTEXT;
DECLARE vCallingNumber VARCHAR(500);
DECLARE vInitiationFilter VARCHAR(1000);
DECLARE vFormFilter VARCHAR(500);
DECLARE vAgentFilter VARCHAR(1000);
DECLARE vQueueFilter VARCHAR(1000);

-- Handle calling number filter
IF pCallingNumber = '' OR pCallingNumber IS NULL THEN
    SET vCallingNumber = ' AND 1 = 1 ';
ELSE
    SET vCallingNumber = CONCAT(' AND CD.DNIS = "', pCallingNumber, '"');
END IF;

-- Handle initiation method filter
IF pInitiationMethod IS NULL OR pInitiationMethod = '' THEN
    SET vInitiationFilter = ' AND 1 = 1 ';
ELSE
    SET vInitiationFilter = CONCAT(' AND FIND_IN_SET(CD.InitiationMethod, "', pInitiationMethod, '")');
END IF;

-- Handle form ID filter
IF pFormId IS NULL OR pFormId = '' THEN
    SET vFormFilter = ' AND 1 = 1 ';
ELSE
    SET vFormFilter = CONCAT(' AND CRM.form_id = "', pFormId, '"');
END IF;

-- Handle agent name filter
IF pAgentName IS NULL OR pAgentName = '' THEN
    SET vAgentFilter = ' AND 1 = 1 ';
ELSE
    SET vAgentFilter = CONCAT(' AND FIND_IN_SET(CD.Agent, "', pAgentName, '")');
END IF;

-- Handle queue name filter
IF pQueueName IS NULL OR pQueueName = '' THEN
    SET vQueueFilter = ' AND 1 = 1 ';
ELSE
    SET vQueueFilter = CONCAT(' AND FIND_IN_SET(CRM.queue_id, "', pQueueName, '")');
END IF;

-- Build dynamic SQL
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
        vAgentFilter,
        vQueueFilter,
    ' ORDER BY CRM.created_date DESC'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

END