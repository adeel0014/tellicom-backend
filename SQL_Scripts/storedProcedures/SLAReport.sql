CREATE DEFINER=`admin`@`%` PROCEDURE `SLAReport`(
	  p_StartDate     date
	, p_EndDate       date
	, p_Queueid       varchar(5000)
	, p_QueueDuration int
    , p_SLA			  int
    , p_Interval      varchar(200)
)
BEGIN
    DECLARE finished                   INTEGER DEFAULT 0;
    DECLARE v_DisconnectTimestamp	   varchar(100) DEFAULT "";
    DECLARE v_InitiationTimestamp      varchar(100);
    DECLARE v_QueueName                varchar(100) DEFAULT "";
    DECLARE v_QueueDuration            varchar(100) DEFAULT "";
    DECLARE v_AgentInteractionDuration varchar(100) DEFAULT "";
    DECLARE v_LongestHoldDuration      varchar(100) DEFAULT "";
    DECLARE v_ACW                      varchar(100) DEFAULT "";
    DECLARE v_Disconnectreason         varchar(100) DEFAULT "";
    DECLARE v_NextContactId            varchar(100) DEFAULT "";
    DECLARE v_InitiationMethod         varchar(100) DEFAULT "";
    DECLARE v_Offerred                 varchar(100) DEFAULT "";
    DECLARE V_Avg_Speed_Ans            varchar(100) DEFAULT "";
    DECLARE v_Max_Que_dur              varchar(100) DEFAULT "";
    DECLARE v_Calls_Handled            varchar(100) DEFAULT "";
    DECLARE v_Max_Handled              varchar(100) DEFAULT "";
    DECLARE v_Avg_Handled              varchar(100) DEFAULT "";
    DECLARE v_Calls_Abandoned		   INTEGER DEFAULT 0;
    DECLARE v_OB_Call		   		   INTEGER DEFAULT 0;
    DECLARE v_Service_Level            varchar(100) DEFAULT "";
    DECLARE v_Handled                  varchar(100) DEFAULT "";
    DECLARE v_wrapUpTime               varchar(100) DEFAULT "";
    DECLARE v_Transfer_Calls           varchar(100) DEFAULT "";
    DECLARE v_Transfer_Calls_Con       INTEGER DEFAULT 0;
    DECLARE v_EnqueueTimestamp 		   DATETIME;
    DECLARE v_DequeueTimestamp		   DATETIME;
    DECLARE v_Avg_Time_Aband		   INTEGER DEFAULT 0;
    DECLARE v_currhour				   DATETIME;
    DECLARE v_endhour				   DATETIME;
    DECLARE v_pastarthour			   DATETIME;
    DECLARE v_paendhour				   DATETIME;
    DECLARE v_Max_QueueDuration        varchar(100) DEFAULT ""; 
    DECLARE v_Max_AgentInteractionDuration varchar(100) DEFAULT "";
    
    
    DECLARE curtmpCall_Detail CURSOR FOR
    select
           InitiationTimestamp
         , QueueName
         , QueueDuration
         , AgentInteractionDuration
         , LongestHoldDuration
         , ACW
         , Disconnectreason
         , NextContactId
         , InitiationMethod
         , CallType
         , EnqueueTime
         , DequeueTime
         , DisconnectTimestamp
         , 
         (Select MAX(tcd.QueueDuration)
        from Reporting_Call_Detail tcd
        where tcd.QueueName = CD.QueueName
          and date(DisconnectTimestamp) = date(CD.DisconnectTimestamp)
          ) Max_QueueDuration,
          (
          Select Count(tcd.AgentInteractionDuration)
        from Reporting_Call_Detail tcd
        where tcd.QueueName = CD.QueueName
          and date(DisconnectTimestamp) = date(CD.DisconnectTimestamp)
          ) Max_AgentInteractionDuration
		,
        (
        Select Count(tcd.QueueDuration)
          from Reporting_Call_Detail tcd
        where tcd.QueueName = CD.QueueName
          and tcd.QueueDuration != 0
          and date(DisconnectTimestamp) = date(CD.DisconnectTimestamp)
          and IFNULL(tcd.QueueDuration,1) > 
				Case when tcd.ConnectedToAgentTimestamp is null and tcd.DisconnectReason = 'CUSTOMER_DISCONNECT'
				  then
					IFNULL(p_QueueDuration,IFNULL(tcd.QueueDuration,0))
				  else
					-1
				 end
		) Max_QueueDuration
    from
           Reporting_Call_Detail CD
    where
           1 = 1
           and CD.InitiationTimestamp between concat(p_StartDate, ' 00:00:00') AND concat(p_EndDate, ' 23:59:59')
           and FIND_IN_SET(UPPER(CD.QueueId),UPPER(p_Queueid))
           #and IFNULL(CD.QueueDuration,1) > IFNULL(p_QueueDuration,IFNULL(CD.QueueDuration,0))
           and CD.DisconnectTimestamp between concat(p_StartDate, ' 00:00:00') AND concat(p_EndDate, ' 23:59:59');
    
    DECLARE CONTINUE HANDLER 
	FOR NOT FOUND SET finished = 1;
    
    DROP TEMPORARY TABLE IF EXISTS tmpQueueDetails;
    
    Create TEMPORARY table tmpQueueDetails(
                                                  v_Date 		  VARCHAR(500)
                                                , Queue           VARCHAR(500)
                                                , Offerred        INTEGER
                                                , Max_Que_dur     INTEGER
                                                , Calls_Hand      INTEGER
                                                , Calls_Abandoned INTEGER
                                                , Service_Level	  VARCHAR(500)
                                                , Contacts_que	  INTEGER
											);
    
    DROP TEMPORARY TABLE IF EXISTS tmpCall_Detail;
    DROP TEMPORARY TABLE IF EXISTS tmpOfferred;
    DROP TEMPORARY TABLE IF EXISTS tmpAvg_Speed;
    DROP TEMPORARY TABLE IF EXISTS tmpMax_Que_dur;
    DROP TEMPORARY TABLE IF EXISTS tmpCalls_Handled;
    
    DROP TEMPORARY TABLE IF EXISTS tempcurend;
    CREATE TEMPORARY TABLE tempcurend (currdate datetime, endtime datetime);
    
    CREATE TEMPORARY TABLE IF NOT EXISTS tmpCall_Detail AS
    select *
    from
           Reporting_Call_Detail CD
    where
           1 = 1
           and CD.InitiationTimestamp between concat(p_StartDate, ' 00:00:00') AND concat(p_EndDate, ' 23:59:59')
           and FIND_IN_SET(UPPER(CD.QueueId),IFNULL(UPPER(p_Queueid),UPPER(CD.QueueId)))
           and CD.DisconnectTimestamp between concat(p_StartDate, ' 00:00:00') AND concat(p_EndDate, ' 23:59:59');
	
    CREATE TEMPORARY TABLE IF NOT EXISTS tmpOfferred AS
    select  *
    from
           tmpCall_Detail tCD
    where  IFNULL(tCD.QueueDuration,1) > 
    Case when ConnectedToAgentTimestamp is null and DisconnectReason = 'CUSTOMER_DISCONNECT'
      then
		IFNULL(p_QueueDuration,IFNULL(tCD.QueueDuration,0))
      else
        -1
	 end;
           
	CREATE TEMPORARY TABLE IF NOT EXISTS tmpMax_Que_dur AS
    select  *
    from
           tmpCall_Detail tCD;
           
	CREATE TEMPORARY TABLE IF NOT EXISTS tmpCalls_Handled AS
    select  *
    from
           tmpCall_Detail tCD;

IF Upper(p_Interval) = 'DAILY'
   then
BEGIN
    OPEN curtmpCall_Detail;
    getCurrentState:
    LOOP
        FETCH curtmpCall_Detail
        INTO
              v_InitiationTimestamp
            , v_QueueName
            , v_QueueDuration
            , v_AgentInteractionDuration
            , v_LongestHoldDuration
            , v_ACW
            , v_Disconnectreason
            , v_NextContactId
            , v_InitiationMethod
            , v_Transfer_Calls
            , v_EnqueueTimestamp
            , v_DequeueTimestamp
            , v_DisconnectTimestamp
            , v_Max_Que_dur
            , v_Calls_Handled
            , v_Offerred;
        
        IF finished = 1 THEN
            LEAVE getCurrentState;
        END
        IF;
        
        set v_Avg_Handled = v_AgentInteractionDuration + v_LongestHoldDuration + v_ACW;
       
        
        set v_Max_Handled = v_AgentInteractionDuration + v_LongestHoldDuration + v_ACW;
        
        if (v_AgentInteractionDuration is null or v_AgentInteractionDuration = 0)  and 
		   v_Disconnectreason = 'CUSTOMER_DISCONNECT' and 
           v_NextContactId is null
	    then
           set v_Calls_Abandoned := 1;
		else
           set v_Calls_Abandoned := 0;
	    end if;
        #8
        if UPPER(v_Transfer_Calls) = 'TRANSFER'
         then
           set v_Transfer_Calls_Con := 1;
		else
           set v_Transfer_Calls_Con := 0;
		end if;
        #9
        if v_InitiationMethod = 'OUTBOUND'
         THEN
            set v_OB_Call := 1;
	    else
           set v_OB_Call := 0;
		END IF;
        #13
        if v_Calls_Abandoned = 1
		  then
            set v_Avg_Time_Aband = v_QueueDuration;
        else
		    set v_Avg_Time_Aband = 0;
        end if;
        #10
        if v_QueueDuration < p_SLA and v_QueueDuration != 0
          then
           set v_QueueDuration = 1;
		else
           set v_QueueDuration = 0;
		end if;
        #11
        set v_Service_Level = (p_SLA / v_Offerred) * 100;
        #12
        set v_Handled = (v_Calls_Handled / v_Offerred) * 100;
        
        
        
        INSERT into tmpQueueDetails
               (      v_Date
                    , Queue
                    , Offerred
                    , Max_Que_dur
                    , Calls_Hand
                    , Calls_Abandoned
                    , Service_Level
                    , Contacts_que
               )
               values
               (      v_DisconnectTimestamp
                    , v_QueueName
                    , v_Offerred
                    , v_Max_Que_dur
                    , v_Calls_Handled
                    , v_Calls_Abandoned
                    , v_Service_Level
                    , v_QueueDuration
               )
        ;
    
    END
    LOOP getCurrentState;
    CLOSE curtmpCall_Detail;
END;

select Count(1) total_count
from
(
select 
	 DATE(v_Date) v_Date
	, Queue
	, Offerred Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  DATE(v_Date)
	, Queue
	, Calls_Hand
)Temp;

select 
	  DATE(v_Date) v_Date
	, Queue
	, Offerred Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  DATE(v_Date)
	, Offerred
	, Queue
	, Calls_Hand
	#, Contacts_que
Order by Queue, v_Date;

End if;

    set v_currhour = concat(p_StartDate, ' 00:00:00');
	set v_endhour = concat(p_EndDate, ' 23:59:59');

-- execute your queries for every hour
IF Upper(p_Interval) = 'HOURLY'
   then
    WHILE v_currhour <= v_endhour DO
    
    set v_paendhour = DATE_ADD(v_currhour,INTERVAL 1 HOUR);
    
    if v_paendhour > v_endhour
       then
	 Set v_paendhour = v_endhour;
	End if;
    
    Insert into tempcurend values (v_currhour, v_paendhour);
    
    INSERT into tmpQueueDetails
     Select   v_currhour
			, tempSub.QueueName
			, tempSub.v_Offerred
			, tempSub.v_Max_Que_dur
			, tempSub.v_Calls_Handled
			, Case when
				   tempSub.v_AgentInteractionDuration is null or
                   tempSub.v_AgentInteractionDuration = 0 and
				   tempSub.v_Disconnectreason = 'CUSTOMER_DISCONNECT' and 
				   tempSub.v_NextContactId is null
				then
				    1
				else
                    0
			  end v_Calls_Abandoned 
		    , Case when tempSub.v_QueueDuration < p_SLA and tempSub.v_QueueDuration != 0
				  then
				    1
				else
				    0
			  end v_QueueDuration
     from
     (
     
	 select
              tcd.InitiationTimestamp
            , tcd.QueueName
            , tcd.QueueDuration v_QueueDuration
            , tcd.AgentInteractionDuration v_AgentInteractionDuration
            , tcd.LongestHoldDuration
            , tcd.ACW v_ACW
            , tcd.Disconnectreason v_Disconnectreason
            , tcd.NextContactId v_NextContactId
            , tcd.InitiationMethod v_InitiationMethod
            , tcd.CallType v_Transfer_Calls
            , tcd.EnqueueTime v_EnqueueTimestamp
            , tcd.DequeueTime v_DequeueTimestamp
            , 0 v_wrapUpTime
        ,(Select Count(taso.QueueDuration)
			  from Reporting_Call_Detail taso
			where taso.QueueName = tcd.QueueName
              and taso.QueueDuration != 0
              and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Offerred
        ,(
        Select MAX(tasm.QueueDuration)
        from Reporting_Call_Detail tasm
        where tasm.QueueName = tcd.QueueName
          and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Max_Que_dur
        ,(
        Select Count(tasc.AgentInteractionDuration)
        from Reporting_Call_Detail tasc
        where tasc.QueueName = tcd.QueueName
          and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Calls_Handled
	from Reporting_Call_Detail tcd
    where 1 = 1
	  and tcd.InitiationTimestamp between concat(p_StartDate, ' 00:00:00') AND concat(p_EndDate, ' 23:59:59')
	  and FIND_IN_SET(UPPER(tcd.QueueId),IFNULL(UPPER(p_Queueid),UPPER(tcd.QueueId)))
	  and tcd.DisconnectTimestamp between concat(p_StartDate, ' 00:00:00') AND concat(p_EndDate, ' 23:59:59')
	  and DisconnectTimestamp between v_currhour and v_paendhour
     ) tempSub;
     
     set v_currhour = DATE_ADD(v_currhour,INTERVAL 1 HOUR);
     
   END WHILE;

select Count(1) total_count
from
(
select 
	  v_Date
	, Queue
	, Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  v_Date
	, Queue
	, Offerred
	, Calls_Hand
)Temp;

select 
	  v_Date
	, Queue
	, Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  v_Date
	, Queue
	, Offerred
	, Calls_Hand
Order by Queue, v_Date;
  
END if;

    set v_currhour = concat(p_StartDate, ' 00:00:00');
	set v_endhour = concat(p_EndDate, ' 23:59:59');

-- execute your queries for every 30 Minute
IF Upper(p_Interval) = '30 MINUTE'
   then
    WHILE v_currhour <= v_endhour DO
    
    set v_paendhour = DATE_ADD(v_currhour,INTERVAL 30 Minute);
    
    if v_paendhour > v_endhour
       then
	 Set v_paendhour = v_endhour;
	End if;
    
    Insert into tempcurend values (v_currhour, v_paendhour);
    
    INSERT into tmpQueueDetails
     Select   v_currhour
			, tempSub.QueueName
			, tempSub.v_Offerred
			, tempSub.v_Max_Que_dur
			, tempSub.v_Calls_Handled
			, Case when
				   tempSub.v_AgentInteractionDuration is null or
                   tempSub.v_AgentInteractionDuration = 0 and
				   tempSub.v_Disconnectreason = 'CUSTOMER_DISCONNECT' and 
				   tempSub.v_NextContactId is null
				then
				    1
				else
                    0
			  end v_Calls_Abandoned
			, Case when tempSub.v_QueueDuration < p_SLA and tempSub.v_QueueDuration != 0
				  then
				    1
				else
				    0
			  end v_QueueDuration
			from
     (
	 select
              tcd.InitiationTimestamp
            , tcd.QueueName
            , tcd.AgentInteractionDuration v_AgentInteractionDuration
            , tcd.Disconnectreason v_Disconnectreason
            , tcd.NextContactId v_NextContactId
        ,(Select Count(taso.QueueDuration)
			  from tmpOfferred taso
			where taso.QueueName = tcd.QueueName
              and taso.QueueDuration != 0
              and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Offerred
        ,(
        Select MAX(tasm.QueueDuration)
        from tmpMax_Que_dur tasm
        where tasm.QueueName = tcd.QueueName
          and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Max_Que_dur
        ,(
        Select Count(tasc.AgentInteractionDuration)
        from tmpCalls_Handled tasc
        where tasc.QueueName = tcd.QueueName
          and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Calls_Handled
	from tmpCall_Detail tcd
   where 1 = 1
     and DisconnectTimestamp between v_currhour and v_paendhour
     ) tempSub;
     
     Set v_currhour = DATE_ADD(v_currhour,INTERVAL 30 Minute);
   END WHILE;

      
select Count(1) total_count
from
(
select 
	  v_Date
	, Queue
	, Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  v_Date
	, Queue
	, Offerred
	, Calls_Hand
) Temp;

select 
	  v_Date
	, Queue
	, Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  v_Date
	, Queue
	, Offerred
	, Calls_Hand
Order by Queue, v_Date;
  
END if;

-- execute your queries for every 15 Minute
IF Upper(p_Interval) = '15 MINUTE'
   then
    WHILE v_currhour <= v_endhour DO
    
    set v_paendhour = DATE_ADD(v_currhour,INTERVAL 15 Minute);
    
    if v_paendhour > v_endhour
       then
	 Set v_paendhour = v_endhour;
	End if;
    
    Insert into tempcurend values (v_currhour, v_paendhour);
    
    INSERT into tmpQueueDetails
     Select   v_currhour
			, tempSub.QueueName
			, tempSub.v_Offerred
			, tempSub.v_Max_Que_dur
			, tempSub.v_Calls_Handled
			, Case when
				   tempSub.v_AgentInteractionDuration is null or
                   tempSub.v_AgentInteractionDuration = 0 and
				   tempSub.v_Disconnectreason = 'CUSTOMER_DISCONNECT' and 
				   tempSub.v_NextContactId is null
				then
				    1
				else
                    0
			  end v_Calls_Abandoned 
			, Case when tempSub.v_QueueDuration < p_SLA and tempSub.v_QueueDuration != 0
				  then
				    1
				else
				    0
			  end v_QueueDuration
     from
     (
	 select
              tcd.InitiationTimestamp
            , tcd.QueueName
            , tcd.AgentInteractionDuration v_AgentInteractionDuration
            , tcd.Disconnectreason v_Disconnectreason
            , tcd.NextContactId v_NextContactId
        ,(Select Count(taso.QueueDuration)
			  from tmpOfferred taso
			where taso.QueueName = tcd.QueueName
              and taso.QueueDuration != 0
              and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Offerred
        ,(
        Select MAX(tasm.QueueDuration)
        from tmpMax_Que_dur tasm
        where tasm.QueueName = tcd.QueueName
          and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Max_Que_dur
        ,(
        Select Count(tasc.AgentInteractionDuration)
        from tmpCalls_Handled tasc
        where tasc.QueueName = tcd.QueueName
          and DisconnectTimestamp between v_currhour and v_paendhour
		) v_Calls_Handled
	from tmpCall_Detail tcd
   where 1 = 1
     and DisconnectTimestamp between v_currhour and v_paendhour
     ) tempSub;
     

     Set v_currhour = DATE_ADD(v_currhour,INTERVAL 15 Minute);
   END WHILE;
 
select Count(1) total_count
from
(
select 
	  v_Date
	, Queue
	, Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
    from
       tmpQueueDetails
GROUP BY
	  v_Date
	, Queue
	, Offerred
	, Calls_Hand
)Temp;

select 
	  v_Date
	, Queue
	, Offerred
	, MAX(Max_Que_dur) Max_Que_dur
	, Calls_Hand
	, Sum(Calls_Abandoned) Calls_Abandoned
    , (Sum(Contacts_que) / Offerred) * 100 Service_Level
from
       tmpQueueDetails
GROUP BY
	  v_Date
	, Queue
	, Offerred
	, Calls_Hand
Order by Queue, v_Date;
  
END if;

END
