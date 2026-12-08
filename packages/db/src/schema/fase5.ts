import {
  boolean,
  index,
  int,
  json,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";

export const customRoles = mysqlTable("custom_roles", {
  id: varchar("id", { length: 36 }).primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description"),
  hierarchyLevel: int("hierarchy_level").notNull().default(1),
  permissions: json("permissions").$type<string[]>().notNull().default([]),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { fsp: 3 }).defaultNow().onUpdateNow().notNull(),
});

export const catalogProducts = mysqlTable("catalog_products", {
  id: varchar("id", { length: 36 }).primaryKey(),
  slug: varchar("slug", { length: 80 }).notNull().unique(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 64 }).notNull().default("digital"),
  priceCents: int("price_cents").notNull().default(0),
  productType: varchar("product_type", { length: 32 }).notNull().default("external_link"),
  externalUrl: varchar("external_url", { length: 500 }),
  downloadUrl: varchar("download_url", { length: 500 }),
  pluginId: varchar("plugin_id", { length: 64 }),
  imageUrl: varchar("image_url", { length: 500 }),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: int("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { fsp: 3 }).defaultNow().onUpdateNow().notNull(),
});

export const catalogOrders = mysqlTable(
  "catalog_orders",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    productId: varchar("product_id", { length: 36 }).notNull(),
    amountCents: int("amount_cents").notNull().default(0),
    paymentMethod: varchar("payment_method", { length: 24 }).notNull().default("wallet"),
    status: varchar("status", { length: 24 }).notNull().default("pending"),
    transactionId: varchar("transaction_id", { length: 36 }),
    fulfillmentData: json("fulfillment_data").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [index("catalog_orders_user_idx").on(table.userId)],
);

export const apiKeys = mysqlTable(
  "api_keys",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    keyPrefix: varchar("key_prefix", { length: 16 }).notNull(),
    keyHash: varchar("key_hash", { length: 64 }).notNull().unique(),
    keyType: varchar("key_type", { length: 24 }).notNull().default("client"), // application | client | reseller
    permissions: json("permissions").$type<string[]>().notNull().default([]),
    allowedIps: json("allowed_ips").$type<string[]>().notNull().default([]),
    lastUsedAt: timestamp("last_used_at", { fsp: 3 }),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [index("api_keys_user_idx").on(table.userId)],
);
