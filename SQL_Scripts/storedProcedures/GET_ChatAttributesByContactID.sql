CREATE DEFINER=`admin`@`%` PROCEDURE `GET_ChatAttributesByContactID`(
	IN contactId CHAR(36)
)
BEGIN
	DECLARE wrap_ups VARCHAR(200);
	DECLARE tags VARCHAR(200);

	SELECT GROUP_CONCAT(w.Name SEPARATOR ', ') INTO wrap_ups
	FROM Omningage.Contact_Wrapup cw
	LEFT JOIN Omningage.Wrapup_Codes w ON cw.WrapupId = w.WrapupId
	WHERE cw.ContactId = contactId
	GROUP BY cw.ContactId;

	SELECT GROUP_CONCAT(t.Name SEPARATOR ', ') INTO tags
    FROM Omningage.Contact_Tag ct
	LEFT JOIN Omningage.Tag t ON ct.TagId = t.TagId
	WHERE ct.ContactId = contactId
	GROUP BY ct.ContactId;

	SELECT 
		ContactId,
		wrap_ups AS WrapUps,
        tags AS Tags;
END