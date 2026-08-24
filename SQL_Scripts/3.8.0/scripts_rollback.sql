
-- OMNI-21209 Rollback script for evaluation dashboard configuration in admin panel 
DELETE FROM Admin_Configurations_V2 WHERE configName = 'EnableEvaluationDashboard';

--- reversal for  OMNI-21063
 
DROP TABLE IF EXISTS Evaluations;

-- OMNI-21063 Re Creation of table Agent_Evaluation_Stats

CREATE TABLE Agent_Evaluation_Stats (
    AgentId VARCHAR(36) NOT NULL,
    EvaluationFormId VARCHAR(36) NOT NULL,
    EvaluationFormTitle VARCHAR(250),
    AvgEvaluationScore DECIMAL(10,2),
    AvgWeightedEvaluationScore DECIMAL(10,2),
    AutomaticFailPercent DECIMAL(10,2),
    EvaluationsPerformed INT,
    PRIMARY KEY (AgentId, EvaluationFormId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- OMNI-21035 Delete Table UserFeedback

DROP TABLE IF EXISTS UserFeedback;

-- OMNI-21035 Delete columns from User_Settings

ALTER TABLE User_Setting
DROP COLUMN FeedbackSubmitted,
DROP COLUMN ExpectedFeedbackDate,
DROP COLUMN ShowFeedback;

-- OMNI-21299 Rollback index creation on Evaluations table

DROP INDEX idx_evaluation_performed_date ON Evaluations;

-- OMNI-22555 Delete columns from 

ALTER TABLE User_Setting
DROP COLUMN ReleaseNotesDate