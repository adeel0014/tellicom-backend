
-- OMNI-21209 Add DB script for evaluation dashboard configuration in admin panel
INSERT INTO Admin_Configurations_V2 (`configName`, `value`, `role`) VALUES ('EnableEvaluationDashboard', '0', 'Supervisor');

-- OMNI-21063
 
CREATE TABLE Evaluations (
  EvaluationId VARCHAR(45) PRIMARY KEY,
  EvaluationFormId VARCHAR(45),
  AgentId VARCHAR(36),
  ContactId VARCHAR(36),
  AutoEvaluated BOOLEAN,
  FormTitle VARCHAR(256),
  AutomaticFail BOOLEAN,
  EvaluationPerformedDate DATETIME,
  EvaluationScore DECIMAL(5,2),
  PerformedBy VARCHAR(256),
  CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- OMNI-21063 Dropping Unused Table

DROP TABLE IF EXISTS Agent_Evaluation_Stats;

-- OMNI-21035 Create Table UserFeedback

CREATE TABLE UserFeedback (
  Id INT AUTO_INCREMENT PRIMARY KEY,
  UserId VARCHAR(50)NOT NULL,
  ReleaseVersion VARCHAR(10),
  FeedbackScore INT,
  UserComments VARCHAR(256),
  CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT FK_UserFeedback_User FOREIGN KEY (UserId) REFERENCES Users(UserId)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- OMNI-21035 Adding columns in User_Setting

ALTER TABLE User_Setting
ADD COLUMN ShowFeedback BOOLEAN NOT NULL DEFAULT TRUE,
ADD COLUMN ExpectedFeedbackDate DATETIME,
ADD COLUMN FeedbackSubmitted BOOLEAN NOT NULL DEFAULT FALSE;

--OMNI-21035 Update User_Setting Table to set ExpectedFeedbackDate to 7 days ahead after Release is deployed

UPDATE User_Setting
SET ExpectedFeedbackDate = DATE_ADD(CURDATE(), 
INTERVAL 7 DAY), ShowFeedback = 1, FeedbackSubmitted = 0;

-- OMNI-21299 create index on Evaluations table

CREATE INDEX idx_evaluation_performed_date ON Evaluations(EvaluationPerformedDate);

-- OMNI-22555 Adding column in User_Setting

ALTER TABLE User_Setting
ADD COLUMN ReleaseNotesDate timestamp;