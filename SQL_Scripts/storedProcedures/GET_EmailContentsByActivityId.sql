CREATE DEFINER=`admin`@`%` PROCEDURE `GET_EmailContentsByActivityId`(
    IN activityIdParam VARCHAR(255)
)
BEGIN
    SELECT ActivityId, ThreadId, ActivityTime, Type, TEXT, ContactId, Channel, Attributes, Status, AgentName 
    FROM `Omningage`.Email_Activity
    WHERE ActivityId = activityIdParam COLLATE utf8mb4_unicode_ci;
END
