CREATE DEFINER=`admin`@`%` PROCEDURE `dump_Data_ReportingUserEventdetail`()
BEGIN
    
    INSERT INTO Reporting_User_Event_Detail
    SELECT * FROM User_Event_Detail Where date(EventTimeStamp) < date(DATE_SUB(curdate(), INTERVAL 1 DAY));
    
    DELETE FROM User_Event_Detail Where date(EventTimeStamp) < date(DATE_SUB(curdate(), INTERVAL 1 DAY));
    
    INSERT INTO messages(message,created_at)
    VALUES('Test MySQL Event',NOW());
    
END
