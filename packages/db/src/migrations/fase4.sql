-- Fase 4: Multi-subdomain mandiri, AI Support & efisiensi token
ALTER TABLE `support_tickets` ADD COLUMN `escalated` boolean NOT NULL DEFAULT false;
ALTER TABLE `support_tickets` ADD COLUMN `ai_replies` int NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS `user_domains` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(36) NOT NULL,
  `server_id` varchar(36) NULL,
  `subdomain` varchar(100) NOT NULL,
  `full_domain` varchar(255) NOT NULL UNIQUE,
  `record_type` varchar(16) NOT NULL DEFAULT 'A',
  `target` varchar(255) NOT NULL,
  `port` int NULL,
  `srv_service` varchar(64) NULL,
  `proxied` boolean NOT NULL DEFAULT false,
  `cloudflare_record_id` varchar(128) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `user_domains_user_idx` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `ai_usage` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(36) NOT NULL,
  `day` varchar(10) NOT NULL,
  `requests` int NOT NULL DEFAULT 0,
  `prompt_tokens` int NOT NULL DEFAULT 0,
  `completion_tokens` int NOT NULL DEFAULT 0,
  `cache_hits` int NOT NULL DEFAULT 0,
  UNIQUE KEY `ai_usage_user_day_unique` (`user_id`, `day`)
);

CREATE TABLE IF NOT EXISTS `ai_response_cache` (
  `id` varchar(64) PRIMARY KEY,
  `question` text NOT NULL,
  `answer` text NOT NULL,
  `hits` int NOT NULL DEFAULT 0,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
