-----Insert Admin configs for Customer Profiles-----

INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CustomerProfileForVoice', '', 'System');
INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CustomerProfileForChat', '', 'System');
INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CustomerProfileDomainName', '', 'System');

-----Insert Admin configs for Cases-----

INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CasesForVoice', '', 'System');
INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CasesForChat', '', 'System');
INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CasesDomainName', '', 'System');
INSERT INTO `Admin_Configurations_V2` (`configName`, `value`, `role`) VALUES ('CasesDomainARN', '', 'System');

-----Updated character limit to 100 for DisplayName in Variable_Layout-----

ALTER TABLE `Variable_Layout` CHANGE COLUMN `DisplayName` `DisplayName` VARCHAR(100) NOT NULL ;