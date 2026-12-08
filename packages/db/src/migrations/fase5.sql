-- Fase 5: Multi-Role Hierarkis, Katalog Produk Digital, & Pterodactyl API Keys
ALTER TABLE `user` ADD COLUMN `created_by` varchar(36) NULL;

CREATE TABLE IF NOT EXISTS `custom_roles` (
  `id` varchar(36) PRIMARY KEY,
  `slug` varchar(64) NOT NULL UNIQUE,
  `name` varchar(120) NOT NULL,
  `description` text NULL,
  `hierarchy_level` int NOT NULL DEFAULT 1,
  `permissions` json NOT NULL,
  `is_system` boolean NOT NULL DEFAULT false,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `catalog_products` (
  `id` varchar(36) PRIMARY KEY,
  `slug` varchar(80) NOT NULL UNIQUE,
  `title` varchar(160) NOT NULL,
  `description` text NULL,
  `category` varchar(64) NOT NULL DEFAULT 'digital',
  `price_cents` int NOT NULL DEFAULT 0,
  `product_type` varchar(32) NOT NULL DEFAULT 'external_link',
  `external_url` varchar(500) NULL,
  `download_url` varchar(500) NULL,
  `plugin_id` varchar(64) NULL,
  `image_url` varchar(500) NULL,
  `is_active` boolean NOT NULL DEFAULT true,
  `sort_order` int NOT NULL DEFAULT 0,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS `catalog_orders` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(36) NOT NULL,
  `product_id` varchar(36) NOT NULL,
  `amount_cents` int NOT NULL DEFAULT 0,
  `payment_method` varchar(24) NOT NULL DEFAULT 'wallet',
  `status` varchar(24) NOT NULL DEFAULT 'pending',
  `transaction_id` varchar(36) NULL,
  `fulfillment_data` json NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `catalog_orders_user_idx` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `api_keys` (
  `id` varchar(36) PRIMARY KEY,
  `user_id` varchar(36) NOT NULL,
  `name` varchar(120) NOT NULL,
  `key_prefix` varchar(16) NOT NULL,
  `key_hash` varchar(64) NOT NULL UNIQUE,
  `key_type` varchar(24) NOT NULL DEFAULT 'client',
  `permissions` json NOT NULL,
  `allowed_ips` json NOT NULL,
  `last_used_at` timestamp(3) NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY `api_keys_user_idx` (`user_id`)
);
