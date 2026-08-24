CREATE DEFINER=`admin`@`%` PROCEDURE `Data_Replicating`()
BEGIN

INSERT IGNORE INTO Reporting_User_Event_Detail (

    SELECT * FROM User_Event_Detail 
        WHERE CreatedAt >=  DATE_SUB(current_timestamp(), INTERVAL 1 HOUR)

 );

END
