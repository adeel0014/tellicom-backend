
-- create table routing profiles announcements :OMNI-20093

CREATE TABLE Announcements_RoutingProfile (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    AnnouncementId INT NOT NULL,
    RoutingProfileId VARCHAR(128) NOT NULL,
    CONSTRAINT FK_AnnouncementId
        FOREIGN KEY (AnnouncementId)
        REFERENCES Announcements(Id),
    CONSTRAINT FK_RoutingProfileId
        FOREIGN KEY (RoutingProfileId)
        REFERENCES Routing_Profile(RoutingProfileId)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- script to create association between routing profile and Announcements :OMNI-20093

INSERT INTO Announcements_RoutingProfile (AnnouncementId, RoutingProfileId)
SELECT    A.Id AS AnnouncementId,
       R.RoutingProfileId AS RoutingProfileId
FROM Announcements A
CROSS JOIN Routing_Profile R  where R.isDeleted=0;




ALTER TABLE Routing_Profile MODIFY COLUMN Name VARCHAR(127) NOT NULL;


ALTER TABLE Users MODIFY COLUMN UserName VARCHAR(255) NOT NULL;

ALTER TABLE Security_Profile MODIFY COLUMN SecurityProfileName VARCHAR(127) NOT NULL;

ALTER TABLE QuickConnect MODIFY COLUMN Name  VARCHAR(255) NOT NULL;

ALTER TABLE Queue_Detail  MODIFY COLUMN QueueName  VARCHAR(127) NOT NULL;


ALTER TABLE Users 
MODIFY COLUMN FirstName VARCHAR(255) NOT NULL,
MODIFY COLUMN LastName VARCHAR(300) NOT NULL;