
-- OMNI-22820 delete new columns in OmniCustomerDetails table for SaaS account details
ALTER TABLE OmniCustomerDetails 
DROP COLUMN SaaSAccountID,
DROP COLUMN SaaSAccountRegion;


DROP TABLE IF EXISTS AIContextFeedback;

-- OMNI-22827 Drop table 'AIContextFlags' and 'AIRiskIndicators' that were added to store context flags

DROP TABLE IF EXISTS AIRiskIndicators;
DROP TABLE IF EXISTS AIContextFlags;

-- OMNI-22825 Drop and recreate stored procedure 'AuditLogs' to remove filtering based on QueueId and Channel for better tracking of AI context feedback and flags
DROP PROCEDURE IF EXISTS AuditLogs;
DELIMITER $$
CREATE DEFINER=`admin`@`%` PROCEDURE `AuditLogs`(
    IN pLimit	 INT,
    IN pOffset	 INT
    )
BEGIN
select COUNT(*) as RowCount
  from AuditLogs;
select *
  from AuditLogs order by DateCreated desc
  LIMIT pLimit OFFSET pOffset;
  
  END
  DELIMITER $$
-- AuditLogs procedure ends
