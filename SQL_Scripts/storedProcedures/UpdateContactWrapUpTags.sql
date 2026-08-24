CREATE DEFINER=`admin`@`%` PROCEDURE `UpdateContactWrapUpTags`(
	IN pContactId varchar(50),
    IN pWrapUpIds VARCHAR(5000),
	IN pTagIds VARCHAR(5000),
    IN pUserName VARCHAR(45)
)
BEGIN

	SET SQL_SAFE_UPDATES = 0;
	DROP temporary TABLE IF EXISTS tmpSplit;
    CREATE temporary TABLE tmpSplit 
	(
		Id INT
	);
    
   	
   IF LENGTH(pWrapUpIds)>0
    THEN
		
		CALL Split(pWrapUpIds, ",");

        Delete From Contact_Wrapup where ContactId = pContactId;
        
        INSERT INTO Contact_Wrapup (WrapupId,ContactId,UpdatedBy,UpdatedDate)
		SELECT ID,pCOntactId,pUserName,NOW() FROM tmpSplit;        
		DELETE FROM tmpSplit;
	else
		Delete From Contact_Wrapup where ContactId = pContactId;
    END IF;
    
	IF LENGTH(pTagIds)>0
    THEN
		CALL Split(pTagIds, ",");
        Delete From Contact_Tag where ContactId = pContactId;        
        INSERT INTO Contact_Tag (TagId,ContactId,UpdatedBy,UpdatedDate)
		SELECT ID,pCOntactId,pUserName,NOW() FROM tmpSplit;        
		DELETE FROM tmpSplit;
	else
		Delete From Contact_Tag where ContactId = pContactId;
    END IF;
    
		

END