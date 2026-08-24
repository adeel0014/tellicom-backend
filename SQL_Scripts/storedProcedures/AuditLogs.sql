CREATE DEFINER=`admin`@`%` PROCEDURE `AuditLogs`(
    IN pLimit      INT,
    IN pOffset     INT,
    IN pModule     VARCHAR(255),
    IN pSubModule  VARCHAR(255),
    IN pUserId     VARCHAR(1000),
    IN pEventType  VARCHAR(500),
    IN pDate       DATE
)
BEGIN
    DECLARE vSixMonthsAgo DATETIME DEFAULT DATE_ADD(NOW(), INTERVAL -6 MONTH);

    SELECT COUNT(*) AS RowCount
    FROM AuditLogs
    WHERE
        DateCreated >= vSixMonthsAgo
        AND (pModule    IS NULL OR Module     = pModule)
        AND (pSubModule IS NULL OR COALESCE(SubModule, '') = pSubModule)
        AND (pUserId    IS NULL OR FIND_IN_SET(CreatedBy, pUserId) > 0)
        AND (pEventType IS NULL OR FIND_IN_SET(EventType, pEventType) > 0)
        AND (pDate      IS NULL OR DATE(DateCreated) = pDate);

    SELECT
        id,
        Module,
        COALESCE(SubModule, 'No Sub-module') AS SubModule,
        CreatedBy,
        Name,
        EventType,
        Reason,
        DateCreated
    FROM AuditLogs
    WHERE
        DateCreated >= vSixMonthsAgo
        AND (pModule    IS NULL OR Module     = pModule)
        AND (pSubModule IS NULL OR COALESCE(SubModule, '') = pSubModule)
        AND (pUserId    IS NULL OR FIND_IN_SET(CreatedBy, pUserId) > 0)
        AND (pEventType IS NULL OR FIND_IN_SET(EventType, pEventType) > 0)
        AND (pDate      IS NULL OR DATE(DateCreated) = pDate)
    ORDER BY DateCreated DESC
    LIMIT pLimit OFFSET pOffset;
END