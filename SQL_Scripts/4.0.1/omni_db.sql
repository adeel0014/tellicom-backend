
ALTER TABLE UserAccounts.Master_Configuration
ADD COLUMN ContextSummary TINYINT(1) NOT NULL DEFAULT 0,
ADD COLUMN AIFeature TINYINT(1) NOT NULL DEFAULT 0,


CREATE TABLE `InternalCallLogs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `SenderId` varchar(36) NOT NULL,
  `SenderName` varchar(255) NOT NULL,
  `ReceiverId` varchar(36) NOT NULL,
  `ReceiverName` varchar(255) NOT NULL,
  `PeerId` varchar(255) NOT NULL,
  `CallDuration` int DEFAULT NULL,
  `Action` varchar(50) NOT NULL,
  `createdAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `agentId` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_internal_sender` (`SenderId`),
  KEY `fk_internal_receiver` (`ReceiverId`),
  CONSTRAINT `fk_internal_receiver` FOREIGN KEY (`ReceiverId`) REFERENCES `Users` (`UserId`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_internal_sender` FOREIGN KEY (`SenderId`) REFERENCES `Users` (`UserId`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=265 DEFAULT CHARSET=latin1