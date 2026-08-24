
DELIMITER //

DROP PROCEDURE IF EXISTS `QueueReportsWithContactMetricswithoutorg`;
CREATE PROCEDURE `QueueReportsWithContactMetricswithoutorg` (
    IN `startDate` DATETIME,
    IN `endDate` DATETIME,
    IN `queueIdList` TEXT 
)
BEGIN
    -- Create a temporary table with filtered data
    CREATE TEMPORARY TABLE TempFilteredData AS
    SELECT d.ContactId, d.QueueId, d.UserId, d.InitiationMethod, d.InitiationTimestamp, d.AgentInteractionDuration, d.CustomerHoldDuration,
           d.ACW, d.QueueDuration, d.EnqueueTime, d.DequeueTime, d.DisconnectReason,
           Callback_detail.ContactId AS CallbackContactId,
           q.QueueName, d.DNIS,
           d.Channel, q.QueueName AS qQueueName
    FROM Reporting_Call_Detail d
    INNER JOIN Queue_Detail q ON d.QueueId = q.QueueID
    LEFT OUTER JOIN Reporting_Call_Detail Callback_detail
        ON Callback_detail.ContactId = d.InitialContactId
        AND d.InitiationMethod = 'CALLBACK'
    WHERE d.InitiationTimestamp BETWEEN startDate AND endDate
    AND FIND_IN_SET(d.QueueId, IFNULL(queueIdList, d.QueueId));

    SELECT ROUND(sum(d.ACW)/COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL))) AS ACW,
           ROUND(AVG(CASE WHEN d.InitiationMethod <> 'OUTBOUND' THEN d.QueueDuration END)) AS AverageQueueAnswerTime,
           ROUND(SUM( IFNULL(CAST(d.AgentInteractionDuration AS SIGNED), 0) + IFNULL(CAST(d.CustomerHoldDuration AS SIGNED), 0) +
               IFNULL(CAST(d.ACW AS SIGNED), 0)
           ) / COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL))) AS AverageHandled,
           ROUND(AVG(CASE WHEN d.AgentInteractionDuration > 0 THEN d.AgentInteractionDuration ELSE NULL END)) AS AgentInteractionDurationPrevious,
           ROUND(SUM(IFNULL(CAST(d.AgentInteractionDuration AS SIGNED), 0)) / COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL))) AS AgentInteractionDuration,
           ROUND(AVG(d.CustomerHoldDuration)) AS CustomerHoldDuration,
           COUNT(IF(d.AgentInteractionDuration > 0 OR d.ACW > 0, 1, NULL)) AS ContactHandled,
           COUNT(IF((d.InitiationMethod = 'INBOUND' OR d.InitiationMethod = 'TRANSFER' OR d.InitiationMethod = 'WEBRTC_API' OR d.InitiationMethod = 'QUEUE_TRANSFER' OR d.Channel = 'CHAT')
               AND d.QueueName IS NOT NULL AND d.UserId IS NOT NULL, d.InitiationMethod, NULL)) AS ContactHandledIncoming,
           SUM(d.InitiationMethod = 'OUTBOUND' AND d.AgentInteractionDuration > 0) AS ContactHandledOutbound,
           qQueueName as QueueName,
            COUNT(d.DequeueTime) AS ContactQueued,
           COUNT(IF(d.CustomerHoldDuration > 0 AND d.DisconnectReason IN ('CUSTOMER_DISCONNECT', 'AGENT_DISCONNECT'), 1, NULL)) AS ContactHoldDisconnect,
           COUNT(IF((d.InitiationMethod = 'INBOUND' OR d.InitiationMethod = 'WEBRTC_API'  OR d.Channel = 'CHAT') AND d.EnqueueTime IS NOT NULL, d.InitiationMethod, NULL)) AS ContactsTranferInFromQueue,
           COUNT(IF(d.InitiationMethod = 'OUTBOUND' AND d.QueueId IS NOT NULL, d.InitiationMethod, NULL)) AS ContactsTranferOutFromQueue,
           ROUND((SUM(TIMESTAMPDIFF(SECOND, d.EnqueueTime, d.DequeueTime) <= 60) / COUNT(d.EnqueueTime)) * 100, 2) AS ContactDequeuedTime60,
           ROUND((SUM(TIMESTAMPDIFF(SECOND, d.EnqueueTime, d.DequeueTime) <= 120) / COUNT(d.EnqueueTime)) * 100, 2) AS ContactDequeuedTime120,
           COUNT(d.DequeueTime) AS ContactDequeued,
           ROUND(AVG(CASE WHEN d.QueueDuration > 0 AND d.UserId IS NULL THEN d.QueueDuration ELSE NULL END)) AS AverageQueueAbandonTime,
           COUNT(IF( d.InitiationMethod not  IN ('OUTBOUND') AND d.AgentInteractionDuration IS NULL, 1, NULL)) AS ContactAbandoned
    FROM TempFilteredData d
    GROUP BY d.QueueId;
DROP TEMPORARY TABLE IF EXISTS TempFilteredData;
END //

DELIMITER ;