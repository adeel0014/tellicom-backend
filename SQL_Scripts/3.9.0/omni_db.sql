CREATE TABLE `LLMTokenConsumption` (
  `id` int NOT NULL AUTO_INCREMENT,
  `monthYear` varchar(20) DEFAULT NULL,
  `customerId` varchar(60) DEFAULT NULL,
  `apiKey` varchar(230) DEFAULT NULL,
  `llmConfigId` int DEFAULT NULL,
  `promptTokenCount` int DEFAULT NULL,
  `candidatesTokenCount` int DEFAULT NULL,
  `totalTokenCount` int DEFAULT NULL,
  `OmniManaged` tinyint(1) DEFAULT NULL,
  `createdAt` datetime DEFAULT NULL,
  `updatedAt` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_month_customer_api` (`monthYear`,`customerId`,`apiKey`,`OmniManaged`)
);

ALTER TABLE `LLMConfiguration` 
ADD COLUMN `geminiFileStoreName` VARCHAR(150) NULL;
