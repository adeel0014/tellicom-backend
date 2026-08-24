
--- OMNI-23412 Rollback: 
--- 1. Drop Table Roles
DROP TABLE IF EXISTS `Roles`;

--- 2. Drop Table OmniAdminPermissions
 DROP TABLE IF EXISTS `OmniAdminPermissions`;

-- 3. Drop Table Role_Permissions
DROP TABLE IF EXISTS `Role_Permissions`;

-- Rollback Seed Data: OmniAdminPermissions
DELETE FROM `OmniAdminPermissions`
WHERE `module_key` IN (
    'APPLICATION_SETTINGS',
    'AI_FEATURES_CONFIGURATION',
    'INTERACTION_EXPLORER',
    'ROLES_MANAGEMENT_AND_USER_ASSOCIATION',
    'USER_MANAGEMENT',
    'SOCIAL_MEDIA',
    'WORKFLOW_MANAGEMENT',
    'ORGANIZATION_MANAGEMENT',
    'AUDIT_LOG',
    'TEMPLATES',
    'ANNOUNCEMENT',
    'WRAP_UP_AND_TAGS',
    'PHONEBOOK',
    'DASHBOARD_MANAGEMENT',
    'IQ_REPORTING'
);

ALTER TABLE UserAccounts.OmniCustomerDetails
DROP COLUMN AdminTenantId;

--- Rollback Seed Data: data_purge_config (user_accounts DB)
DROP INDEX idx_is_enabled ON data_purge_config;
DROP TABLE IF EXISTS data_purge_config;