CREATE TABLE `release_items` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `release_id` varchar(50) DEFAULT NULL,
  `type` varchar(20) DEFAULT NULL,
  `title` varchar(255) NOT NULL,
  `status` varchar(20) DEFAULT 'draft',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `published_at` timestamp NULL DEFAULT NULL,
  `is_published` tinyint(1) DEFAULT NULL,
  `draft_text` text,
  `published_text` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE `releases` (
  `id` int NOT NULL AUTO_INCREMENT,
  `version_number` varchar(50) NOT NULL,
  `title` varchar(255) DEFAULT NULL,
  `status` varchar(20) DEFAULT 'draft',
  `published_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- OMNI-22296 Added new columns in Master_Configuration table for feature toggles

ALTER TABLE UserAccounts.Master_Configuration
ADD COLUMN Evaluations TINYINT(1) NOT NULL DEFAULT 0,
ADD COLUMN InternalCalling TINYINT(1) NOT NULL DEFAULT 0,
ADD COLUMN TaskManagement TINYINT(1) NOT NULL DEFAULT 0,
ADD COLUMN Twitter TINYINT(1) NOT NULL DEFAULT 0,
ADD COLUMN CasesManagement TINYINT(1) NOT NULL DEFAULT 0;


ALTER TABLE UserAccounts.UserFeedback
ADD COLUMN ReleaseId INT REFERENCES releases(id) ON DELETE CASCADE,
ADD COLUMN ReleaseItemId INT REFERENCES release_items(id) ON DELETE SET NULL,
ADD COLUMN TargetType VARCHAR(20); -- 'release' or 'feature'
