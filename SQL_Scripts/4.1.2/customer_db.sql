
--- OMNI-23412 Introduction of Roles Management on Admin
--- Create Table: Roles for Admin

CREATE TABLE `Roles` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(255) DEFAULT NULL,
    `is_system` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL,
    `updated_at` DATETIME NOT NULL,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_roles_name` (`name`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

  -- Create Table: OmniAdminPermissions

CREATE TABLE `OmniAdminPermissions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `module_key` VARCHAR(100) NOT NULL,
    `module_name` VARCHAR(150) NOT NULL,
    `description` VARCHAR(255) DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_omniadminpermissions_module_key` (`module_key`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Create Table: Role_Permissions

CREATE TABLE `Role_Permissions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `role_id` BIGINT NOT NULL,
    `permission_id` BIGINT NOT NULL,
    `permission_type` VARCHAR(100) NOT NULL, 
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),

    CONSTRAINT `fk_role_permissions_role`
        FOREIGN KEY (`role_id`)
        REFERENCES `Roles` (`id`)
        ON DELETE CASCADE,

    CONSTRAINT `fk_role_permissions_admin_permission`
        FOREIGN KEY (`permission_id`)
        REFERENCES `OmniAdminPermissions` (`id`)
        ON DELETE RESTRICT,

    UNIQUE KEY `uk_role_permissions_role_permission`
        (`role_id`, `permission_id`),

    INDEX `idx_role_permissions_role_id` (`role_id`),
    INDEX `idx_role_permissions_permission_id` (`permission_id`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Seed Omni Admin Permissions (System Modules)
INSERT INTO `OmniAdminPermissions`
(`module_key`, `module_name`, `description`, `created_at`)
VALUES
('APPLICATION_SETTINGS', 'Application Settings', 'Access to application settings module', NOW()),
('AI_FEATURES_CONFIGURATION', 'AI Features Configuration', 'Access to AI feature configuration module', NOW()),
('INTERACTION_EXPLORER', 'Interaction Explorer', 'Access to interaction explorer module', NOW()),
('ROLES_MANAGEMENT_AND_USER_ASSOCIATION', 'Roles Management and User Association', 'Access to role management and user association module', NOW()),
('USER_MANAGEMENT', 'User Management', 'Access to user management module', NOW()),
('SOCIAL_MEDIA', 'Social Media', 'Access to social media module', NOW()),
('WORKFLOW_MANAGEMENT', 'Workflow Management', 'Access to workflow management module', NOW()),
('ORGANIZATION_MANAGEMENT', 'Organization Management', 'Access to organization management module', NOW()),
('AUDIT_LOG', 'Audit Log', 'Access to audit log module', NOW()),
('TEMPLATES', 'Templates', 'Access to templates module', NOW()),
('ANNOUNCEMENT', 'Announcement', 'Access to announcement module', NOW()),
('WRAP_UP_AND_TAGS', 'Wrap Up and Tags', 'Access to wrap up and tags module', NOW()),
('PHONEBOOK', 'Phonebook', 'Access to phonebook module', NOW()),
('DASHBOARD_MANAGEMENT', 'Dashboard Management', 'Access to dashboard management module', NOW()),
('IQ_REPORTING', 'IQ Reporting', 'Access to IQ reporting module', NOW());

USE Omningage;

DROP TABLE Admin_users;

CREATE TABLE `Admin_Users` (
    `id`               BIGINT NOT NULL AUTO_INCREMENT,
    `cognito_username`  VARCHAR(128) NOT NULL,
    `email`            VARCHAR(255) NOT NULL,
    `first_name`       VARCHAR(100) NULL,
   `phone_number`     VARCHAR(20) NULL,
    `role_id`          BIGINT NOT NULL,
    `status`           VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `created_at`       DATETIME NOT NULL,
    `updated_at`       DATETIME NOT NULL,
    PRIMARY KEY (`id`),
    CONSTRAINT `uq_admin_users_cognito_username` UNIQUE (`cognito_username`),
    CONSTRAINT `fk_admin_users_role`
        FOREIGN KEY (`role_id`) REFERENCES `Roles`(`id`)
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


----------omni23433------------------------------

INSERT INTO Admin_Configurations_V2 (configName, value, role)
SELECT 'MSTeamsTransferNumber', 'WorkNumber', 'System'
WHERE NOT EXISTS (
    SELECT 1 FROM Admin_Configurations_V2 WHERE configName = 'MSTeamsTransferNumber'
);



ALTER TABLE `Messages`
MODIFY COLUMN `MessageType`
ENUM('text', 'reaction', 'reply', 'event', 'attachment')
NOT NULL DEFAULT 'text';
