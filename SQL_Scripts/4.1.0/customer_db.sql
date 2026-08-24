---crmform table to store the details of the CRM forms created by the admin.

CREATE TABLE CRM_Data (
    id INT AUTO_INCREMENT PRIMARY KEY,
    contact_id VARCHAR(255) NOT NULL UNIQUE,
    form_id INT NOT NULL,
    unique_identifier VARCHAR(150) NOT NULL,
    data JSON NOT NULL,
    created_by VARCHAR(255) NOT NULL,
    created_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(255),
    updated_date DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (form_id) REFERENCES CRM_Form(id),

    INDEX idx_uid (unique_identifier),
    INDEX idx_form (form_id)
);
---------------------------------------------------------------------------
CREATE TABLE CRM_Form_Field (
    id INT AUTO_INCREMENT PRIMARY KEY,
    form_field_key VARCHAR(100) NOT NULL,
    form_id INT NOT NULL,
    section_id INT NOT NULL,
    label VARCHAR(150) DEFAULT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255),
    data_type ENUM('text','number','date','boolean','dropdown','unique_identifier','textarea','script') NOT NULL,
    is_required TINYINT(1) NOT NULL DEFAULT 0,
    mapped_attribute VARCHAR(100),
    display_order INT NOT NULL DEFAULT 0,
    metadata JSON,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
    created_by VARCHAR(60) NOT NULL,
    created_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(60),
    updated_date DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (form_id) REFERENCES CRM_Form(id),
    FOREIGN KEY (section_id) REFERENCES CRM_Form_Section(id)
);

-----------------------------------------------------------------
CREATE TABLE CRM_Form_Section (
    id INT AUTO_INCREMENT PRIMARY KEY,
    section_key VARCHAR(100) NOT NULL UNIQUE,
    form_id INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    display_order INT NOT NULL DEFAULT 0,
    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
    created_by VARCHAR(60) NOT NULL,
    created_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(60),
    updated_date DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (form_id) REFERENCES CRM_Form(id)
);

-----------------------------------------------------------------------

CREATE TABLE CRM_Form (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255),
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
    created_by VARCHAR(60) NOT NULL,
    created_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(60),
    updated_date DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

------------------------------------------------------------

CREATE INDEX idx_field_form ON CRM_Form_Field(form_id);
CREATE INDEX idx_section_form ON CRM_Form_Section(form_id);

----migration script added to migrate the existing data from CRM_Schema to the new tables.admin

USE Omningage;

-- =========================
-- 1. BACKUP
-- =========================
CREATE TABLE IF NOT EXISTS CRM_Schema_backup AS 
SELECT * FROM CRM_Schema;

-- =========================
-- 2. CREATE FORM
-- =========================
INSERT INTO CRM_Form (
    name, description, is_active, is_deleted, created_by
)
VALUES (
    'Dialect Form',
    'Default form for Dialect',
    1,
    0,
    'system'
);

-- =========================
-- 3. GET FORM ID
-- =========================
SET @form_id = (
    SELECT id FROM CRM_Form 
    WHERE name = 'Dialect Form'
    ORDER BY id DESC LIMIT 1
);

-- =========================
-- 4. CREATE SECTION
-- =========================
INSERT INTO CRM_Form_Section (
    section_key,
    form_id,
    name,
    display_order,
    is_deleted,
    created_by
)
VALUES (
    UUID(),
    @form_id,
    'Default Section',
    1,
    0,
    'system'
);

-- =========================
-- 5. GET SECTION ID
-- =========================
SET @section_id = (
    SELECT id FROM CRM_Form_Section 
    WHERE form_id = @form_id
    ORDER BY id DESC LIMIT 1
);

-- =========================
-- 6. MIGRATE FIELDS
-- =========================
INSERT INTO CRM_Form_Field (
    form_field_key,
    form_id,
    section_id,
    name,
    label,
    data_type,
    description,
    mapped_attribute,
    display_order,
    metadata,
    is_required,
    is_active,
    is_deleted,
    created_by,
    created_date
)
SELECT
    cs.Name,
    @form_id,
    @section_id,
    cs.Name,
    cs.DisplayName,

    CASE 
        WHEN LOWER(cs.DataType) IN ('text','string') THEN 'text'
        WHEN LOWER(cs.DataType) IN ('int','number') THEN 'number'
        WHEN LOWER(cs.DataType) = 'date' THEN 'date'
        WHEN LOWER(cs.DataType) IN ('bool','boolean') THEN 'boolean'
        WHEN LOWER(cs.DataType) = 'dropdown' THEN 'dropdown'
        ELSE 'text'
    END,

    cs.Description,
    cs.DefaultValue,
    0,

    CASE 
        WHEN cs.DropdownOptions IS NOT NULL 
        THEN JSON_OBJECT('options', cs.DropdownOptions)
        ELSE NULL
    END,

    0,
    IFNULL(cs.EnableDisable, 1),
    0,
    IFNULL(cs.CreatedBy, 'system'),
    IFNULL(cs.CreateDate, NOW())

FROM CRM_Schema cs;

-- =========================
-- 7. 🔥 SAFE UNIQUE IDENTIFIER FIX
-- =========================

-- Get one field ID safely
SELECT id 
INTO @field_id
FROM CRM_Form_Field
WHERE form_id = @form_id
LIMIT 1;

-- Update using primary key (safe mode compatible)
UPDATE CRM_Form_Field
SET data_type = 'unique_identifier',
    is_required = 1,
    is_active = 1,
    is_deleted = 0
WHERE id = @field_id;

-- =========================
-- 8. VALIDATION
-- =========================

-- Must return 1 row
SELECT id, name, data_type 
FROM CRM_Form_Field
WHERE form_id = @form_id
AND data_type = 'unique_identifier';

-- Count check
SELECT 
    (SELECT COUNT(*) FROM CRM_Schema) AS source_count,
    (SELECT COUNT(*) FROM CRM_Form_Field WHERE form_id = @form_id) AS migrated_count;

--- JSON validation
    SELECT id 
FROM CRM_Form_Field
WHERE metadata IS NOT NULL AND JSON_VALID(metadata) = 0;

-- Sample data
SELECT name, label, data_type 
FROM CRM_Form_Field
WHERE form_id = @form_id
LIMIT 10;
---------------------------------------crmlite_v2 to CRM_data migration script---------------------------------------------------------------

USE Omningage;

-- =========================
-- 1. BACKUP (IMPORTANT)
-- =========================
CREATE TABLE IF NOT EXISTS CrmLite_V2_backup AS
SELECT * FROM CrmLite_V2;

-- =========================
-- 2. GET FORM ID
-- =========================
SET @form_id = (
    SELECT id FROM CRM_Form 
    WHERE name = 'Dialect Form'
    ORDER BY id DESC LIMIT 1
);

-- =========================
-- 3. MIGRATE DATA
-- =========================
INSERT INTO CRM_Data (
    contact_id,
    form_id,
    unique_identifier,
    data,
    created_by,
    created_date
)
SELECT
    c.ContactId,
    @form_id,
    IFNULL(c.CustomerId, c.ContactId),

    JSON_ARRAYAGG(
        JSON_OBJECT(
            'name', c.Name,
            'value', c.Value
        )
    ),

    'system',
    IFNULL(MIN(c.CreateDate), NOW())

FROM CrmLite_V2 c
WHERE c.ContactId IS NOT NULL
GROUP BY c.ContactId, c.CustomerId;

-- =========================
-- 4. VALIDATION
-- =========================

-- Count validation
SELECT 
    COUNT(DISTINCT ContactId) AS source_contacts,
    (SELECT COUNT(*) FROM CRM_Data WHERE form_id = @form_id) AS migrated_contacts
FROM CrmLite_V2;

-- JSON validation
SELECT id 
FROM CRM_Data
WHERE form_id = @form_id
AND JSON_VALID(data) = 0;

-- Sample data check
SELECT contact_id, data 
FROM CRM_Data
WHERE form_id = @form_id
LIMIT 10;


----crmreport store produce---admin 

CREATE DEFINER=`admin`@`%` PROCEDURE `crm_ReportAdmin_Sp`(
IN pStartDate DATETIME,
IN pEndDate DATETIME,
IN pInitiationMethod VARCHAR(65535),
IN pCallingNumber VARCHAR(500)
)
BEGIN

SELECT
    CRM.contact_id AS ContactId,
    CRM.created_date AS CreateDate,
    COALESCE(CD.Channel, 'NA') AS Channel,
    COALESCE(CD.InitiationMethod, 'NA') AS InitiationMethod,
    CD.InitiationTimestamp,
    CD.DisconnectTimestamp,
    COALESCE(TIMESTAMPDIFF(SECOND, CD.InitiationTimestamp, CD.DisconnectTimestamp), 0) AS Duration,
    COALESCE(CD.ContactAddress, 'NA') AS ContactAddress,
    COALESCE(CD.DNIS, 'NA') AS DNIS,
    CRM.data AS CRMData

FROM CRM_Data CRM
LEFT JOIN Reporting_Call_Detail CD 
    ON CRM.contact_id = CD.ContactID
LEFT JOIN CRM_Form CF 
    ON CRM.form_id = CF.id

WHERE CRM.created_date BETWEEN pStartDate AND pEndDate
AND (CF.is_active = 1 OR CF.is_active IS NULL)
AND (CF.is_deleted = 0 OR CF.is_deleted IS NULL)

-- Calling Number Filter
AND (pCallingNumber IS NULL OR pCallingNumber = '' OR CD.DNIS = pCallingNumber)

-- Initiation Method Filter (comma-separated support)
AND (pInitiationMethod IS NULL OR pInitiationMethod = '' 
     OR FIND_IN_SET(CD.InitiationMethod, pInitiationMethod))

ORDER BY CRM.created_date DESC;

END;