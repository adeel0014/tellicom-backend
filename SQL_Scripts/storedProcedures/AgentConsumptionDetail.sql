CREATE DEFINER=`admin`@`%` PROCEDURE `AgentConsumptionDetail`(
	IN pStartDate datetime,
    IN pEndDate datetime,
    IN pUserNames varchar(5000),
    IN pUserRole varchar(200),
    IN pCustomerID varchar(200)
)
BEGIN
    DECLARE finished   INTEGER DEFAULT 0;
	DECLARE v_StartDate DATETIME;
    DECLARE v_EndDate DATETIME;
    DECLARE v_UserId varchar(500);
    DECLARE v_UserRole varchar(500);
    DECLARE v_UserName varchar(500);
    DECLARE v_CurrentEventType varchar(500);
    DECLARE v_NextEventType varchar(500);
    DECLARE v_CurrentStartTime varchar(500);
    DECLARE v_NextStartTIME varchar(500);
    DECLARE v_Prev_UserId varchar(500) DEFAULT NULL;
    DECLARE v_tmp_UserRole varchar(500) DEFAULT NULL;
    DECLARE v_tmp_UserName varchar(500) DEFAULT NULL;
    DECLARE v_tmp_duration INTEGER DEFAULT 0;
    DECLARE v_tmp_start_time DATETIME;
	DECLARE vSQL VARCHAR(65535);
    DECLARE tbl_name VARCHAR(100);
    
    DECLARE curtmpCurrentState CURSOR FOR 
	 Select Acb.UserId,
			Acb.UserRole,
			Acb.UserName,
			Acb.CurrentEventType,
			Acb.NextEventType,
			Acb.CurrentStartTime,
			#Acb.NextStartTIME
            COALESCE(Acb.NextStartTIME,Acb.CurrentStartTime) NextStartTIME
			from
			(
			SELECT US.UserId,
			US.UserRole,
			US.UserName,
			US.EventType CurrentEventType,
			lead (US.EventType)
			over (PARTITION BY US.UserId order by US.UserId, US.StartDateTime) NextEventType,
			US.StartDateTime CurrentStartTime,
			lead (US.StartDateTime)
			over (PARTITION BY US.UserId order by US.UserId, US.StartDateTime) NextStartTIME
             from tmp_custloginlogout US
			WHERE 1 = 1
			  and US.UserName in (Select distinct UserName from tmpUsrId)
			  and 
				  Case when pCustomerID <> ''
                   then
				   US.CustomerId = pCustomerID
				  else
                  1 = 1
				  end
			  and US.StartDateTime between COALESCE(pStartDate,US.StartDateTime) and COALESCE(pEndDate,US.StartDateTime)
              GROUP BY  US.UserId,
						US.UserRole,
						US.UserName,
						US.EventType,
						US.StartDateTime
              ORDER BY US.UserName,
			           US.StartDateTime,
                       US.UserRole
			) Acb;
    
	DECLARE CONTINUE HANDLER 
	FOR NOT FOUND SET finished = 1;
    
    
    
    DROP TEMPORARY TABLE IF EXISTS temptbl;
       
       Create TEMPORARY table temptbl
		(
		 test varchar(200)
		);
	
    
    DROP TEMPORARY TABLE IF EXISTS tmpTimeLoginLogout;
       
       Create TEMPORARY table tmpTimeLoginLogout
		(
		 UserId varchar(200),
		 UserRole varchar(200),
		 UserName varchar(200),
         v_st_time datetime,
         v_ed_time datetime,
		 Duretion INTEGER
		 );
    
    DROP TEMPORARY TABLE IF EXISTS tmpUsrId;
	CREATE TEMPORARY TABLE IF NOT EXISTS tmpUsrId
        (
			UserName VARCHAR(100)
        );
    
	DROP TEMPORARY TABLE IF EXISTS tmp_custloginlogout;
    set @tbl_name := CONCAT( pCustomerID, '_Login_Logout_Event');
    set @vSQL_Co := CONCAT('CREATE TEMPORARY TABLE tmp_custloginlogout AS SELECT * FROM ',@tbl_name);
    
    PREPARE dynamic_statement FROM @vSQL_Co;
    EXECUTE dynamic_statement;
    DEALLOCATE PREPARE dynamic_statement;
    
    if FIND_IN_SET('Admin',pUserRole) > 0
     then
       Insert into tmpUsrId
       Select UserName
         from tmp_custloginlogout
		where UserRole = 'Admin';
	end if;

       Insert into tmpUsrId
       Select UserName
         from tmp_custloginlogout
		where FIND_IN_SET(UserRole,pUserRole)
          and UserRole <> 'Admin'
          and FIND_IN_SET(UserName,pUserNames);
    
    SET v_StartDate = pStartDate;
    SET v_EndDate = pEndDate;
    
    set v_Prev_UserId = null;
    set v_tmp_start_time = null;
    
    OPEN curtmpCurrentState;
       #select FOUND_ROWS() into v_user_cnt;
       
		getCurrentState: LOOP
				FETCH curtmpCurrentState 
				 INTO v_UserId,
					  v_UserRole,
					  v_UserName,
					  v_CurrentEventType,
					  v_NextEventType,
					  v_CurrentStartTime,
					  v_NextStartTIME;
					IF finished = 1 THEN 
						LEAVE getCurrentState;
					END IF;
                 
                 set v_tmp_UserRole = v_UserRole;
				 set v_tmp_UserName = v_UserName;
                 
                 if v_Prev_UserId <> v_UserName
                  then
                    set v_tmp_start_time = null;
				 end if;
                 
                 if v_CurrentEventType = 'login' and v_tmp_start_time is null
                   then
					set v_tmp_start_time = v_CurrentStartTime;
                 End if;
                 
                 if v_CurrentEventType = 'heartbeat'
                   then
                   if v_tmp_UserName = 'usman.raees'
                   then
					INSERT into temptbl values (concat(v_CurrentStartTime, ' - ' , v_tmp_start_time));
                   end if;
                   
					set v_tmp_duration = (v_CurrentStartTime - v_tmp_start_time);
                    Insert into tmpTimeLoginLogout values (v_UserId, v_tmp_UserRole, v_tmp_UserName, v_tmp_start_time, v_CurrentStartTime, v_tmp_duration);
                    set v_tmp_start_time = null;
                 End if;
                 
				 set v_Prev_UserId = v_UserName;
                 
                 END LOOP getCurrentState;
            
		CLOSE curtmpCurrentState;
    
    Select Su.userid, 
	   Su.UserRole, 
       Su.UserName,
       MIN(v_st_time) CurrentStartTime,
       sum(Su.Duration) Duration
	 from
	(
	select userid, 
		   UserRole, 
		   UserName, 
		   v_st_time, 
		   v_ed_time, 
		   TIMESTAMPDIFF(SECOND,COALESCE(v_st_time,v_ed_time),COALESCE(v_ed_time,v_st_time)) duration 
	from tmpTimeLoginLogout
	) Su
    where Su.Duration is not null
      and Su.Duration <> 0
	Group by
		Su.userid, 
		Su.UserRole, 
		Su.UserName;
    
    #DROP TEMPORARY TABLE IF EXISTS tmpUsrId;
    
    /*
    Select Qwe.UserId,
			UserRole,
			UserName,
			MIN(CurrentStartTime) CurrentStartTime,
			MAX(NextStartTIME) - MIN(CurrentStartTime) Duration
			from
			(
			Select Acb.UserId,
			Acb.UserRole,
			Acb.UserName,
			Acb.CurrentEventType,
			Acb.NextEventType,
			Acb.CurrentStartTime,
			Acb.NextStartTIME
			from
			(
			SELECT US.UserId,
			US.UserRole,
			US.UserName,
			US.EventType CurrentEventType,
			lead (US.EventType)
			over (PARTITION BY US.UserId order by US.UserId, US.StartDateTime) NextEventType,
			US.StartDateTime CurrentStartTime,
			lead (US.StartDateTime)
			over (PARTITION BY US.UserId order by US.UserId, US.StartDateTime) NextStartTIME
			FROM UserAccounts.Login_Logout_Event US
			WHERE 1 = 1
			  and 
                 Case when pUserNames <> ''
                 then 
                 FIND_IN_SET(US.UserName, pUserNames)
                 else
                 1 = 1
                 end
			  and 
				  Case when pUserRole <> ''
                   then
				   FIND_IN_SET(US.UserRole, pUserRole)
				  else
                  1 = 1
				  end
			  and 
				  Case when pCustomerID <> ''
                   then
				   US.CustomerId = pCustomerID
				  else
                  1 = 1
				  end
			  and US.StartDateTime between COALESCE(pStartDate,US.StartDateTime) and COALESCE(pEndDate,US.StartDateTime)
			ORDER BY US.UserId,
			US.StartDateTime
			) Acb
			Where Acb.NextEventType is not null
			) Qwe
			Group BY
			Qwe.UserId,
			UserRole,
			UserName;
*/
 
END
