CREATE DEFINER=`admin`@`%` PROCEDURE `CONTACT_DETAILS_SUMMARY`(
	pStartDate DATETIME,
    pEndDate   DATETIME,
    pChannal   LONGTEXT,
    pInitiationMethod LONGTEXT,
    puserid  LONGTEXT,
    pQueues LONGTEXT
)
BEGIN

SELECT COUNT(Temp.ContactId) TotalContacts, 
	   SUM(Temp.CustomerHoldDuration) TotalHoldTime,
       SUM(Temp.TotalHoldContacts) TotalHoldContacts,
       SUM(Temp.AgentInteractionDuration) AgentInteractionDuration,
       SUM(Temp.ACW) TotalACW,
       COUNT(abandoned_calls) abandoned_calls,
       COUNT(Feedback0) Feedback0,
       COUNT(Feedback1) Feedback1,
       COUNT(Feedback2) Feedback2,
       COUNT(Feedback3) Feedback3,
       COUNT(Feedback4) Feedback4,
       COUNT(Feedback5) Feedback5,
       COUNT(Feedback6) Feedback6,
       COUNT(Feedback7) Feedback7,
       COUNT(Feedback8) Feedback8,
       COUNT(Feedback9) Feedback9,
       COUNT(Feedback10) Feedback10
FROM
(
  SELECT d.ContactId,
	     d.CustomerHoldDuration,
         Case when d.CustomerHoldDuration > 0
         THEN
			1
	     ELSE
			0
	     END TotalHoldContacts,
         d.AgentInteractionDuration,
         d.ACW,
         Case when (d.ConnectedToAgentTimestamp IS NULL) and (d.AgentInteractionDuration ='0')
         THEN
			1
		 END abandoned_calls,
         Case when d.Feedback = 0
         THEN
			1
		 END Feedback0,
         Case when d.Feedback = 1
         THEN
			1
		 END Feedback1,
         Case when d.Feedback = 2
         THEN
			1
		 END Feedback2,
         Case when d.Feedback = 3
         THEN
			1
		 END Feedback3,
         Case when d.Feedback = 4
         THEN
			1
		 END Feedback4,
         Case when d.Feedback = 5
         THEN
			1
		 END Feedback5,
         Case when d.Feedback = 6
         THEN
			1
		 END Feedback6,
         Case when d.Feedback = 7
         THEN
			1
		 END Feedback7,
         Case when d.Feedback = 8
         THEN
			1
		 END Feedback8,
         Case when d.Feedback = 9
         THEN
			1
		 END Feedback9,
         Case when d.Feedback = 10
         THEN
			1
		 END Feedback10
    FROM Reporting_Call_Detail d
    inner JOIN Users u ON d.UserID = u.UserID
    LEFT OUTER JOIN Queue_Detail q ON d.QueueId = q.QueueId
    
    WHERE 1=1
   
    AND FIND_IN_SET(UPPER(d.Channel), IFNULL(pChannal,d.Channel))
    #AND d.AgentInteractionDuration > 3
    AND d.InitiationTimestamp between pStartDate AND pEndDate
    
    AND d.AgentInteractionDuration > 0
    and u.username is not null
    #AND q.QueueName !='null'
    AND FIND_IN_SET(d.InitiationMethod, IFNULL(pInitiationMethod,d.InitiationMethod))
    AND FIND_IN_SET(upper(IFNULL(u.userId,'$')), ifnull(UPPER(puserid),IFNULL(u.userId,'$')))
    AND FIND_IN_SET(upper(IFNULL(q.QueueId,'$')), ifnull(UPPER(pQueues),IFNULL(q.QueueId,'$')))
    ) Temp;
    
END