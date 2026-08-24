ALTER TABLE UserAccounts.OmniCustomerDetails
ADD COLUMN AdminTenantId VARCHAR(100) NULL;

--- OMNI-23421 data_purge_config: tenant-level data retention configuration
-- Database: user_accounts (Master Config DB Account)

CREATE TABLE IF NOT EXISTS data_purge_config (
  id                   INT UNSIGNED     AUTO_INCREMENT PRIMARY KEY,
  tenant_id            VARCHAR(100)     NOT NULL,
  retention_days       INT UNSIGNED     NOT NULL,
  desired_hours_start  TIME             NOT NULL  COMMENT 'UTC - timezone handling deferred to Product',
  desired_hours_end    TIME             NOT NULL  COMMENT 'UTC - timezone handling deferred to Product',
  is_enabled           TINYINT(1)       NOT NULL  DEFAULT 0,
  updated_by           VARCHAR(100)     NULL,
  updated_at           DATETIME         NOT NULL  DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_tenant_purge_config UNIQUE (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Index to support scheduler eligibility lookup by enabled flag (user_accounts DB)
CREATE INDEX idx_is_enabled ON data_purge_config (is_enabled);