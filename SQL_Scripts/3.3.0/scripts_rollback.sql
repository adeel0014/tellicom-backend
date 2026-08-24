
 --- Following changes made in 3.3.0 won't effect the execution flow when reverted back to 3.2.0
 --- 1. Adding a new column for 'Summary' in PostContactSentiment
 --- 2. Adding a new column for 'SubType' in Call_Detail
 --- 3. Updated trigger for adding/updating records in Reporting_Call_Detail
 --- 4. Connect_Resources table is extra table, we don't need to delete it


--- Manual Sync: Create Manual Sync config
INSERT INTO Admin_Configurations_V2 ( configName, value, role)  VALUES ('resourcesSyncedAt', 0, '');
ALTER TABLE QuickConnect MODIFY COLUMN LastModifiedTime varchar(100) NULL DEFAULT NULL;