CREATE DEFINER=`admin`@`%` PROCEDURE `UpdateHeirarchy`()
BEGIN

	SET SQL_SAFE_UPDATES = 0;
	DROP TEMPORARY TABLE IF EXISTS tmpUserlayers;
	 DROP TEMPORARY TABLE IF EXISTS tmpUser_Hierarchy;
	 CREATE TEMPORARY TABLE IF NOT EXISTS tmpUserlayers AS
	 (SELECT CASE WHEN Layer1 Is NULL  OR Layer1 = 'null' Then 'Layer1'
					WHEN Layer2 Is NULL  OR Layer2 = 'null' Then 'Layer2'
					WHEN Layer3 Is NULL   OR Layer3 = 'null'  Then 'Layer3'
					WHEN Layer4 Is NULL  OR Layer4 = 'null' Then  'Layer4'
					WHEN Layer5 Is NULL  OR Layer5 = 'null' Then  'Layer5'
				END AS EmptyLayer,UserId,Layer1,Layer2,Layer3,Layer4,Layer5, HierarchyId	
		FROM User_Hierarchy UH) ;
    
		CREATE TEMPORARY TABLE IF NOT EXISTS tmpUser_Hierarchy AS   
		SELECT Child.UserId,Parent.UserId AS ParentUserId FROM tmpUserlayers Child
		INNER JOIN Users UChild ON UChild.UserId = Child.UserId
		LEFT JOIN User_Hierarchy Parent ON  (Child.EmptyLayer IS NULL
									AND (Parent.Layer5 IS null OR Parent.Layer5 = 'null')
									AND Child.Layer4 = Parent.Layer4
									AND Child.Layer3 = Parent.Layer3
									AND Child.Layer2 = Parent.Layer2
									AND Child.Layer1 = Parent.Layer1)
									OR (Child.EmptyLayer = 'Layer5' 
									AND (Parent.Layer4 IS null OR Parent.Layer4 = 'null')
									AND Child.Layer3 = Parent.Layer3
									AND Child.Layer2 = Parent.Layer2
									AND Child.Layer1 = Parent.Layer1)
									OR (Child.EmptyLayer = 'Layer4' 
									AND (Parent.Layer3 IS null  OR Parent.Layer3 = 'null')                          
									AND Child.Layer2 = Parent.Layer2
									AND Child.Layer1 = Parent.Layer1)
									OR (Child.EmptyLayer = 'Layer3' 
									AND (Parent.Layer2 IS null OR Parent.Layer2 = 'null')
									AND Child.Layer1 = Parent.Layer1) 
									OR (Child.EmptyLayer = 'Layer2'
									AND Parent.Layer1 IS NULL)
		LEFT JOIN Users UParent ON UParent.UserId = Parent.UserId;
		

		UPDATE User_Hierarchy UH
        INNER JOIN tmpUser_Hierarchy TUH ON UH.UserId = TUH.UserId
        SET UH.ParentUserId = '1';

END