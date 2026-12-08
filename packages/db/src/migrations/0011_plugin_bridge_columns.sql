ALTER TABLE `installed_plugins`
  ADD COLUMN `bridge_status` varchar(16) NOT NULL DEFAULT 'pending',
  ADD COLUMN `bridge_secret_enc` text,
  ADD COLUMN `bridge_last_check_at` timestamp(3) NULL,
  ADD COLUMN `bridge_last_error` text,
  ADD COLUMN `bridge_latency_ms` int NULL;
