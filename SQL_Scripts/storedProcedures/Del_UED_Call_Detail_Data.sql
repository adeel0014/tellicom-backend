
DELIMITER $$

CREATE DEFINER=`admin`@`%` PROCEDURE `Del_UED_Call_Detail_Data`()
BEGIN
    DECLARE rows_affected INT DEFAULT 1;

    
    WHILE rows_affected > 0 DO
        DELETE FROM Call_Detail
        WHERE InitiationTimestamp < (CURRENT_TIMESTAMP - INTERVAL 7 DAY)
        LIMIT 1000;

        SET rows_affected = ROW_COUNT();
    END WHILE;
END $$

DELIMITER ;