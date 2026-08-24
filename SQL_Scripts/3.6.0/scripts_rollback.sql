
-- release 3.6.0 reversal OMNI-20093

drop table Announcements_RoutingProfile;



-- Rollback for Routing_Profile Name column
ALTER TABLE Routing_Profile MODIFY COLUMN Name VARCHAR(50) NOT NULL;

-- Rollback for Users UserName column
ALTER TABLE Users MODIFY COLUMN UserName VARCHAR(50) DEFAULT NULL;

-- Rollback for Security_Profile SecurityProfileName column
ALTER TABLE Security_Profile MODIFY COLUMN SecurityProfileName VARCHAR(50) NOT NULL;

-- Rollback for QuickConnect Name column
ALTER TABLE QuickConnect MODIFY COLUMN Name VARCHAR(255) DEFAULT NULL;

-- Rollback for Queue_Detail QueueName column
ALTER TABLE Queue_Detail MODIFY COLUMN QueueName VARCHAR(50) NOT NULL;

-- Rollback for Users FirstName and LastName columns
ALTER TABLE Users 
MODIFY COLUMN FirstName VARCHAR(50) DEFAULT NULL,
MODIFY COLUMN LastName VARCHAR(50) DEFAULT NULL;
