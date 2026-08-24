CREATE TABLE CaseStats (
  TemplateId VARCHAR(50) NOT NULL,
  AvgCaseRelatedContacts VARCHAR(50) DEFAULT NULL,
  AvgCaseResolutionTime VARCHAR(50) DEFAULT NULL,
  CasesCreated VARCHAR(50) DEFAULT NULL,
  PercentCasesFirstContactResolved VARCHAR(50) DEFAULT NULL,
  ReopenedCaseActions VARCHAR(50) DEFAULT NULL,
  ResolvedCaseActions VARCHAR(50) DEFAULT NULL,
  StatDate DATE,
  PRIMARY KEY (TemplateId, StatDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
 

----SMS configurations on admin side (OME-357)----

INSERT INTO Admin_Configurations_V2 (`configName`, `value`, `role`) VALUES ('EnableSMSTranscript', '0', 'System');
INSERT INTO Admin_Configurations_V2 (`configName`, `value`, `role`) VALUES ('DeleteSMSTranscript', '0', 'System');