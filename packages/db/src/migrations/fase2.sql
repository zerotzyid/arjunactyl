CREATE TABLE IF NOT EXISTS `notification_channels` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(255) NOT NULL,
  `channel` varchar(32) NOT NULL,
  `target` varchar(255) NOT NULL,
  `verified` boolean NOT NULL DEFAULT false,
  `otp_code_hash` varchar(128),
  `otp_expires_at` timestamp(3) NULL,
  `opted_out` boolean NOT NULL DEFAULT false,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY `notif_channels_user_channel_uq` (`user_id`, `channel`),
  KEY `notif_channels_user_idx` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `notification_preferences` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(255) NOT NULL,
  `event_type` varchar(64) NOT NULL,
  `email_enabled` boolean NOT NULL DEFAULT true,
  `telegram_enabled` boolean NOT NULL DEFAULT true,
  `whatsapp_enabled` boolean NOT NULL DEFAULT true,
  `quiet_hours_start` varchar(5) NOT NULL DEFAULT '22:00',
  `quiet_hours_end` varchar(5) NOT NULL DEFAULT '06:00',
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY `notif_prefs_user_event_uq` (`user_id`, `event_type`),
  KEY `notif_prefs_user_idx` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `notification_logs` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(255),
  `event_type` varchar(64) NOT NULL,
  `channel` varchar(32) NOT NULL,
  `recipient` varchar(255) NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'sent',
  `attempts` int NOT NULL DEFAULT 1,
  `error_message` text,
  `dedupe_key` varchar(128),
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `notif_logs_user_idx` (`user_id`),
  KEY `notif_logs_dedupe_idx` (`dedupe_key`)
);

CREATE TABLE IF NOT EXISTS `status_components` (
  `id` varchar(36) PRIMARY KEY,
  `name` varchar(255) NOT NULL,
  `slug` varchar(120) NOT NULL UNIQUE,
  `description` text,
  `node_id` varchar(36),
  `status` varchar(32) NOT NULL DEFAULT 'operational',
  `manual_override` boolean NOT NULL DEFAULT false,
  `sort_order` int NOT NULL DEFAULT 0,
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `status_incidents` (
  `id` varchar(36) PRIMARY KEY,
  `title` varchar(255) NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'investigating',
  `impact` varchar(32) NOT NULL DEFAULT 'minor',
  `component_ids` json NOT NULL,
  `updates` json NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `resolved_at` timestamp(3) NULL
);

CREATE TABLE IF NOT EXISTS `status_maintenances` (
  `id` varchar(36) PRIMARY KEY,
  `title` varchar(255) NOT NULL,
  `description` text,
  `component_ids` json NOT NULL,
  `scheduled_start` timestamp(3) NOT NULL,
  `scheduled_end` timestamp(3) NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'scheduled',
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `status_subscribers` (
  `id` varchar(36) PRIMARY KEY,
  `channel` varchar(32) NOT NULL,
  `target` varchar(255) NOT NULL,
  `verified` boolean NOT NULL DEFAULT true,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY `status_sub_channel_target_uq` (`channel`, `target`)
);

CREATE TABLE IF NOT EXISTS `domain_records` (
  `id` varchar(36) PRIMARY KEY,
  `server_id` varchar(36) NOT NULL,
  `subdomain` varchar(100) NOT NULL,
  `full_domain` varchar(255) NOT NULL UNIQUE,
  `record_type` varchar(16) NOT NULL DEFAULT 'A',
  `cloudflare_record_id` varchar(128),
  `target_ip` varchar(64) NOT NULL,
  `port` int,
  `proxied` boolean NOT NULL DEFAULT false,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `domain_records_server_idx` (`server_id`)
);

CREATE TABLE IF NOT EXISTS `abuse_rules` (
  `id` varchar(36) PRIMARY KEY,
  `name` varchar(255) NOT NULL,
  `metric` varchar(64) NOT NULL,
  `threshold` int NOT NULL DEFAULT 90,
  `tier` int NOT NULL DEFAULT 1,
  `review_mode` boolean NOT NULL DEFAULT true,
  `is_active` boolean NOT NULL DEFAULT true,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `abuse_events` (
  `id` varchar(36) PRIMARY KEY,
  `server_id` varchar(36) NOT NULL,
  `user_id` varchar(255) NOT NULL,
  `rule_id` varchar(36),
  `tier` int NOT NULL DEFAULT 1,
  `status` varchar(32) NOT NULL DEFAULT 'flagged',
  `reason` text NOT NULL,
  `evidence` json NOT NULL,
  `actor` varchar(64) NOT NULL DEFAULT 'rule_engine',
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `resolved_at` timestamp(3) NULL,
  KEY `abuse_events_server_idx` (`server_id`),
  KEY `abuse_events_user_idx` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `abuse_appeals` (
  `id` varchar(36) PRIMARY KEY,
  `event_id` varchar(36) NOT NULL,
  `user_id` varchar(255) NOT NULL,
  `message` text NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'pending',
  `admin_note` text,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` timestamp(3) NULL,
  KEY `abuse_appeals_event_idx` (`event_id`)
);

CREATE TABLE IF NOT EXISTS `abuse_reports` (
  `id` varchar(36) PRIMARY KEY,
  `reporter_email` varchar(255) NOT NULL,
  `target_ip_or_domain` varchar(255) NOT NULL,
  `category` varchar(64) NOT NULL,
  `description` text NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'open',
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `telegram_links` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(255) NOT NULL UNIQUE,
  `telegram_chat_id` varchar(64) UNIQUE,
  `telegram_username` varchar(128),
  `link_code` varchar(32),
  `link_code_expires_at` timestamp(3) NULL,
  `linked_at` timestamp(3) NULL,
  KEY `telegram_links_code_idx` (`link_code`)
);

CREATE TABLE IF NOT EXISTS `outgoing_webhooks` (
  `id` varchar(36) PRIMARY KEY,
  `name` varchar(120) NOT NULL,
  `url` varchar(500) NOT NULL,
  `secret` varchar(255) NOT NULL,
  `events` json NOT NULL,
  `is_active` boolean NOT NULL DEFAULT true,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `installed_plugins` (
  `id` varchar(64) PRIMARY KEY,
  `name` varchar(128) NOT NULL,
  `version` varchar(32) NOT NULL,
  `description` text NULL,
  `author` varchar(128) NULL,
  `category` varchar(64) NOT NULL DEFAULT 'general',
  `manifest` json NOT NULL,
  `config` json NOT NULL,
  `files` json NOT NULL,
  `is_active` boolean NOT NULL DEFAULT true,
  `installed_by` varchar(36) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `support_tickets` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(36) NOT NULL,
  `subject` varchar(200) NOT NULL,
  `category` varchar(48) NOT NULL DEFAULT 'general',
  `priority` varchar(24) NOT NULL DEFAULT 'normal',
  `status` varchar(24) NOT NULL DEFAULT 'open',
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `support_ticket_messages` (
  `id` varchar(36) PRIMARY KEY,
  `ticket_id` varchar(36) NOT NULL,
  `sender_id` varchar(36) NOT NULL,
  `sender_role` varchar(16) NOT NULL DEFAULT 'user',
  `message` text NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `announcements` (
  `id` varchar(36) PRIMARY KEY,
  `title` varchar(160) NOT NULL,
  `message` text NOT NULL,
  `tone` varchar(24) NOT NULL DEFAULT 'info',
  `is_active` boolean NOT NULL DEFAULT true,
  `created_by` varchar(36) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
