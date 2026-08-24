CREATE DEFINER=`admin`@`%` PROCEDURE `GetTagsComparison`(
	IN pPeriod VARCHAR(50)
)
BEGIN
	IF pPeriod = 'Monthly'
    THEN
				SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name 
                FROM Reporting_Call_Detail
				INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
				INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
				INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
				WHERE MONTH(Reporting_Call_Detail.InitiationTimestamp) = MONTH(CURDATE());
                
				SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name from Reporting_Call_Detail
				INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
				INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
				INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
				WHERE MONTH(Reporting_Call_Detail.InitiationTimestamp) = MONTH(CURDATE() - INTERVAL 1 MONTH);
				
	END IF;
	IF pPeriod = 'Daily'
    THEN
				SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name 
                FROM   Reporting_Call_Detail
				INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
				INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
				INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
				WHERE DATE(Reporting_Call_Detail.InitiationTimestamp) = CURDATE();
				
                SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name from Reporting_Call_Detail
				INNER JOIN Users on Reporting_Call_Detail.UserID = Users.UserID
				INNER JOIN Contact_Tag on Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
				INNER JOIN Tag on Tag.TagId = Contact_Tag.TagId
				WHERE DATE(Reporting_Call_Detail.InitiationTimestamp) = DATE(DATE_SUB(CURDATE(), INTERVAL 1 DAY));
	END IF;			
	IF pPeriod = 'Weekly'
    THEN
				SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name 
                FROM 	Reporting_Call_Detail
				INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
				INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
				INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
				WHERE WEEKOFYEAR(Reporting_Call_Detail.InitiationTimestamp) = WEEKOFYEAR(CURDATE());
                
				SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name from Reporting_Call_Detail
				INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
				INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
				INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
				WHERE WEEKOFYEAR(Reporting_Call_Detail.InitiationTimestamp) = WEEKOFYEAR(CURDATE())-1;
	END IF;			
	IF pPeriod = 'Quarterly'
    THEN
			SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name 
            FROM Reporting_Call_Detail
			INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
			INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
			INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
			WHERE QUARTER(Reporting_Call_Detail.InitiationTimestamp) = QUARTER(CURDATE());
            
			SELECT Reporting_Call_Detail.UserID,Reporting_Call_Detail.ContactId,Contact_Tag.TagId,Tag.Name 
            FROM Reporting_Call_Detail
			INNER JOIN Users ON Reporting_Call_Detail.UserID = Users.UserID
			INNER JOIN Contact_Tag ON Reporting_Call_Detail.ContactId = Contact_Tag.ContactId
			INNER JOIN Tag ON Tag.TagId = Contact_Tag.TagId
			WHERE QUARTER(Reporting_Call_Detail.InitiationTimestamp) = CASE WHEN QUARTER(CURDATE())-1 = 0 THEN 4 ELSE QUARTER(CURDATE())-1 END;
			
	END IF;
                    
END
