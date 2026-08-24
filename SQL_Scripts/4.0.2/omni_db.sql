
-- OMNI-22820 Add new columns in OmniCustomerDetails table for SaaS account details
ALTER TABLE OmniCustomerDetails 
ADD COLUMN SaaSAccountID VARCHAR(36) NULL AFTER CustomersDynamoTable,
ADD COLUMN SaaSAccountRegion VARCHAR(20) NULL AFTER SaaSAccountID;