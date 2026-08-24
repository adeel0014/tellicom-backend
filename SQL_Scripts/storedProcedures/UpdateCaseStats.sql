DELIMITER //

CREATE PROCEDURE UpdateCaseStats(
    IN p_TemplateId VARCHAR(50),
    IN p_AvgCaseRelatedContacts VARCHAR(50),
    IN p_AvgCaseResolutionTime VARCHAR(50),
    IN p_CasesCreated VARCHAR(50),
    IN p_PercentCasesFirstContactResolved VARCHAR(50),
    IN p_ReopenedCaseActions VARCHAR(50),
    IN p_ResolvedCaseActions VARCHAR(50),
    IN p_StatDate DATE
)
BEGIN
    DECLARE v_exists INT;

    SELECT COUNT(*)  INTO v_exists FROM CaseStats  WHERE TemplateId = p_TemplateId AND StatDate = p_StatDate;

    IF v_exists > 0 THEN
        UPDATE CaseStats
        SET AvgCaseRelatedContacts = p_AvgCaseRelatedContacts,
            AvgCaseResolutionTime = p_AvgCaseResolutionTime,
            CasesCreated = p_CasesCreated,
            PercentCasesFirstContactResolved = p_PercentCasesFirstContactResolved,
            ReopenedCaseActions = p_ReopenedCaseActions,
            ResolvedCaseActions = p_ResolvedCaseActions
        WHERE TemplateId = p_TemplateId AND StatDate = p_StatDate;
    ELSE
       
        INSERT INTO CaseStats (TemplateId, AvgCaseRelatedContacts, AvgCaseResolutionTime, CasesCreated, PercentCasesFirstContactResolved, ReopenedCaseActions, ResolvedCaseActions, StatDate)
        VALUES (p_TemplateId, p_AvgCaseRelatedContacts, p_AvgCaseResolutionTime, p_CasesCreated, p_PercentCasesFirstContactResolved, p_ReopenedCaseActions, p_ResolvedCaseActions, p_StatDate);
    END IF;
END //

DELIMITER ;