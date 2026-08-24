----------------------------------------------
-- Description: This script adds a new column 'ProductFeedback' to the 'Master_Configuration' table.
ALTER TABLE Master_Configuration
ADD ProductFeedback tinyint(1) NOT NULL DEFAULT '0';