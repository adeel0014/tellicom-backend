ALTER TABLE AISuggestions 
ADD COLUMN channel VARCHAR(25) DEFAULT NULL;



ALTER TABLE Phone_Book
ADD COLUMN is_public TINYINT(1) NOT NULL DEFAULT 1;


ALTER TABLE UserAccounts.LLMConfiguration
ADD COLUMN email TINYINT(1) NOT NULL DEFAULT 1 AFTER Instructions,
ADD COLUMN chat TINYINT(1) NOT NULL DEFAULT 0 AFTER ChannelEmail;

-- UserAccounts DB
CREATE TABLE UserFeedback (
  Id int NOT NULL AUTO_INCREMENT,
  UserId varchar(50) NOT NULL,
  ReleaseVersion varchar(10) DEFAULT NULL,
  FeedbackScore int DEFAULT NULL,
  UserComments varchar(256) DEFAULT NULL,
  CustomerId varchar(50) NOT NULL,
  AgentName VARCHAR(150) NOT NULL,
  CreatedAt datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (Id)

) ENGINE=InnoDB AUTO_INCREMENT=54 DEFAULT CHARSET=latin1

-- Customer DB Add Column to Email_Activity Table
ALTER TABLE Email_Activity
ADD COLUMN MessageText VARCHAR(750) NULL DEFAULT NULL AFTER TEXT;
