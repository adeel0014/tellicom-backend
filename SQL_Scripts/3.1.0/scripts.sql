-----Insert Admin configs for Step-By-Step Guide-----

INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('StepByStepGuide', '', 'System');

---- create table regarding voice authentication amazon connect----- 

CREATE TABLE VoiceID_Result (
  Id int NOT NULL AUTO_INCREMENT,
  ContactId varchar(50) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
  GeneratedSpeakerId varchar(50) DEFAULT NULL,
  AuthResult varchar(20) DEFAULT NULL,
  AuthScore int DEFAULT NULL,
  AuthScoreThreshold int DEFAULT NULL,
  AuthMinimumSpeechInSeconds int DEFAULT NULL,
  GeneratedFraudsterId varchar(50) DEFAULT NULL,
  FraudReasons varchar(150) DEFAULT NULL,
  FraudResult varchar(50) DEFAULT NULL,
  RiskScoreKnownFraudster varchar(50) DEFAULT NULL,
  RiskScoreSyntheticSpeech varchar(50) DEFAULT NULL,
  RiskScoreVoiceSpoofing varchar(50) DEFAULT NULL,
  ScoreThreshold varchar(50) DEFAULT NULL,
  WatchlistId varchar(50) DEFAULT NULL,
  SpeakerEnrolled varchar(10) DEFAULT NULL,
  SpeakerOptedOut varchar(10) DEFAULT NULL,
  CreatedDate DATETIME  NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedDate DATETIME  NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (Id),
  KEY fk_contactid1 (ContactId),
  CONSTRAINT fk_contactid1 FOREIGN KEY (ContactId) REFERENCES Reporting_Call_Detail (ContactId)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

INSERT INTO Admin_Configurations_V2 (`id`, `configName`, `value`, `role`) VALUES ('102', 'XTwitterTranscript', '1', 'System');
INSERT INTO Admin_Configurations_V2 (`id`, `configName`, `value`, `role`) VALUES ('103', 'DeleteXTwitterTranscript', '0', 'System');

UPDATE Contact_Wrapup set UpdatedDate=DATE_FORMAT(FROM_UNIXTIME(SUBSTRING(UpdatedDate, 1, 10)), '%Y-%m-%d %H:%i:%s')  where LENGTH(UpdatedDate) = 13;
 
UPDATE Contact_Tag set UpdatedDate=DATE_FORMAT(FROM_UNIXTIME(SUBSTRING(UpdatedDate, 1, 10)), '%Y-%m-%d %H:%i:%s')  where LENGTH(UpdatedDate) = 13;

ALTER TABLE Contact_Wrapup
MODIFY COLUMN UpdatedDate DATETIME DEFAULT NULL;

ALTER TABLE Contact_Tag
MODIFY COLUMN UpdatedDate DATETIME DEFAULT NULL;

ALTER TABLE Email_Config
ADD COLUMN `EnableEmailSubject` INT NULL DEFAULT 0;
