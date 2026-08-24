CREATE DEFINER=`admin`@`%` PROCEDURE `GetWrapUpsComparison`(
	IN pPeriod VARCHAR(50)
)
BEGIN
	IF pPeriod = 'Monthly'
    THEN
			SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
            INNER JOIN Contact_Wrapup ON Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes ON Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
            WHERE MONTH(Reporting_Call_Detail.InitiationTimestamp) = MONTH(CURDATE());
            
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
            INNER JOIN Contact_Wrapup on Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
            INNER JOIN Wrapup_Codes on Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
            WHERE MONTH(Reporting_Call_Detail.InitiationTimestamp) = MONTH(CURRENT_DATE - INTERVAL 1 MONTH);
				
	END IF;
	IF pPeriod = 'Daily'
    THEN
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
            INNER JOIN Contact_Wrapup ON Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
            INNER JOIN Wrapup_Codes ON Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
            WHERE DATE(Reporting_Call_Detail.InitiationTimestamp) = CURDATE();
            
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
			INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
			INNER JOIN Contact_Wrapup ON Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
            INNER JOIN Wrapup_Codes ON Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
			WHERE DATE(Reporting_Call_Detail.InitiationTimestamp) = DATE(DATE_SUB(NOW(), INTERVAL 1 DAY));
	END IF;			
	IF pPeriod = 'Weekly'
    THEN
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users on Reporting_Call_Detail.UserID = Users.UserID
			INNER JOIN Contact_Wrapup on Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes on Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
			WHERE WEEKOFYEAR(Reporting_Call_Detail.InitiationTimestamp) = WEEKOFYEAR(NOW());
            
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
            INNER JOIN Contact_Wrapup ON Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes ON Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
            WHERE WEEKOFYEAR(Reporting_Call_Detail.InitiationTimestamp) = WEEKOFYEAR(NOW())-1;
	END IF;			
	IF pPeriod = 'Quarterly'
    THEN
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
			INNER JOIN Contact_Wrapup ON Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
			INNER JOIN Wrapup_Codes ON Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
            WHERE QUARTER(Reporting_Call_Detail.InitiationTimestamp) = QUARTER(CURDATE());
            
            SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Wrapup.WrapupId,Wrapup_Codes.Name 
            FROM Reporting_Call_Detail
            INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
			INNER JOIN Contact_Wrapup ON Reporting_Call_Detail.ContactId = Contact_Wrapup.ContactId
            INNER JOIN Wrapup_Codes ON Wrapup_Codes.WrapupId = Contact_Wrapup.WrapupId
			WHERE QUARTER(Reporting_Call_Detail.InitiationTimestamp) = CASE WHEN QUARTER(CURDATE())-1 = 0 THEN 4 ELSE QUARTER(CURDATE())-1 END;

			
	END IF;
                    
END