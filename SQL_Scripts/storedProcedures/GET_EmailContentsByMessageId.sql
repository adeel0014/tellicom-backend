CREATE DEFINER=`admin`@`%` PROCEDURE `GET_EmailContentsByMessageId`(
    IN messageIdParam VARCHAR(255)
)
BEGIN
    SELECT ActivityId, ThreadId, ActivityTime, Type, TEXT, ContactId, Channel, Attributes, Status, AgentName 
    FROM `Omningage-UAT`.Email_Activity
    WHERE MessageId = messageIdParam COLLATE utf8mb4_unicode_ci;
END
