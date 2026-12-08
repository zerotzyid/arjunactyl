import {
  boolean,
  index,
  int,
  json,
  mysqlTable,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/mysql-core";
import { user } from "./auth";
import { nodes } from "./nodes";
import { servers } from "./servers";

export const notificationChannels = mysqlTable(
  "notification_channels",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    channel: varchar("channel", { length: 32 }).notNull(), // email | telegram | whatsapp
    target: varchar("target", { length: 255 }).notNull(),
    verified: boolean("verified").notNull().default(false),
    otpCodeHash: varchar("otp_code_hash", { length: 128 }),
    otpExpiresAt: timestamp("otp_expires_at", { fsp: 3 }),
    optedOut: boolean("opted_out").notNull().default(false),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { fsp: 3 })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    unique("notif_channels_user_channel_uq").on(table.userId, table.channel),
    index("notif_channels_user_idx").on(table.userId),
  ],
);

export const notificationPreferences = mysqlTable(
  "notification_preferences",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    emailEnabled: boolean("email_enabled").notNull().default(true),
    telegramEnabled: boolean("telegram_enabled").notNull().default(true),
    whatsappEnabled: boolean("whatsapp_enabled").notNull().default(true),
    quietHoursStart: varchar("quiet_hours_start", { length: 5 }).notNull().default("22:00"),
    quietHoursEnd: varchar("quiet_hours_end", { length: 5 }).notNull().default("06:00"),
    updatedAt: timestamp("updated_at", { fsp: 3 })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    unique("notif_prefs_user_event_uq").on(table.userId, table.eventType),
    index("notif_prefs_user_idx").on(table.userId),
  ],
);

export const notificationLogs = mysqlTable(
  "notification_logs",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 }).references(() => user.id, { onDelete: "set null" }),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    channel: varchar("channel", { length: 32 }).notNull(),
    recipient: varchar("recipient", { length: 255 }).notNull(),
    status: varchar("status", { length: 32 }).notNull().default("sent"),
    attempts: int("attempts").notNull().default(1),
    errorMessage: text("error_message"),
    dedupeKey: varchar("dedupe_key", { length: 128 }),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [
    index("notif_logs_user_idx").on(table.userId),
    index("notif_logs_dedupe_idx").on(table.dedupeKey),
  ],
);

export const statusComponents = mysqlTable("status_components", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  description: text("description"),
  nodeId: varchar("node_id", { length: 36 }).references(() => nodes.id, { onDelete: "set null" }),
  status: varchar("status", { length: 32 }).notNull().default("operational"),
  manualOverride: boolean("manual_override").notNull().default(false),
  sortOrder: int("sort_order").notNull().default(0),
  updatedAt: timestamp("updated_at", { fsp: 3 })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const statusIncidents = mysqlTable("status_incidents", {
  id: varchar("id", { length: 36 }).primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  status: varchar("status", { length: 32 }).notNull().default("investigating"),
  impact: varchar("impact", { length: 32 }).notNull().default("minor"),
  componentIds: json("component_ids").$type<string[]>().notNull().default([]),
  updates: json("updates")
    .$type<Array<{ status: string; message: string; createdAt: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { fsp: 3 }),
});

export const statusMaintenances = mysqlTable("status_maintenances", {
  id: varchar("id", { length: 36 }).primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  componentIds: json("component_ids").$type<string[]>().notNull().default([]),
  scheduledStart: timestamp("scheduled_start", { fsp: 3 }).notNull(),
  scheduledEnd: timestamp("scheduled_end", { fsp: 3 }).notNull(),
  status: varchar("status", { length: 32 }).notNull().default("scheduled"),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});

export const statusSubscribers = mysqlTable(
  "status_subscribers",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    channel: varchar("channel", { length: 32 }).notNull(),
    target: varchar("target", { length: 255 }).notNull(),
    verified: boolean("verified").notNull().default(true),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [unique("status_sub_channel_target_uq").on(table.channel, table.target)],
);

export const domainRecords = mysqlTable(
  "domain_records",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    serverId: varchar("server_id", { length: 36 })
      .notNull()
      .references(() => servers.id, { onDelete: "cascade" }),
    subdomain: varchar("subdomain", { length: 100 }).notNull(),
    fullDomain: varchar("full_domain", { length: 255 }).notNull().unique(),
    recordType: varchar("record_type", { length: 16 }).notNull().default("A"),
    cloudflareRecordId: varchar("cloudflare_record_id", { length: 128 }),
    targetIp: varchar("target_ip", { length: 64 }).notNull(),
    port: int("port"),
    proxied: boolean("proxied").notNull().default(false),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [index("domain_records_server_idx").on(table.serverId)],
);

export const abuseRules = mysqlTable("abuse_rules", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  metric: varchar("metric", { length: 64 }).notNull(),
  threshold: int("threshold").notNull().default(90),
  tier: int("tier").notNull().default(1), // 0=pantau, 1=tandai, 2=batasi, 3=suspend
  reviewMode: boolean("review_mode").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});

export const abuseEvents = mysqlTable(
  "abuse_events",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    serverId: varchar("server_id", { length: 36 })
      .notNull()
      .references(() => servers.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ruleId: varchar("rule_id", { length: 36 }).references(() => abuseRules.id, { onDelete: "set null" }),
    tier: int("tier").notNull().default(1),
    status: varchar("status", { length: 32 }).notNull().default("flagged"),
    reason: text("reason").notNull(),
    evidence: json("evidence").$type<Record<string, unknown>>().notNull().default({}),
    actor: varchar("actor", { length: 64 }).notNull().default("rule_engine"),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
    resolvedAt: timestamp("resolved_at", { fsp: 3 }),
  },
  (table) => [
    index("abuse_events_server_idx").on(table.serverId),
    index("abuse_events_user_idx").on(table.userId),
  ],
);

export const abuseAppeals = mysqlTable(
  "abuse_appeals",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    eventId: varchar("event_id", { length: 36 })
      .notNull()
      .references(() => abuseEvents.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("pending"),
    adminNote: text("admin_note"),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
    reviewedAt: timestamp("reviewed_at", { fsp: 3 }),
  },
  (table) => [index("abuse_appeals_event_idx").on(table.eventId)],
);

export const abuseReports = mysqlTable("abuse_reports", {
  id: varchar("id", { length: 36 }).primaryKey(),
  reporterEmail: varchar("reporter_email", { length: 255 }).notNull(),
  targetIpOrDomain: varchar("target_ip_or_domain", { length: 255 }).notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  description: text("description").notNull(),
  status: varchar("status", { length: 32 }).notNull().default("open"),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});

export const telegramLinks = mysqlTable(
  "telegram_links",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" })
      .unique(),
    telegramChatId: varchar("telegram_chat_id", { length: 64 }).unique(),
    telegramUsername: varchar("telegram_username", { length: 128 }),
    linkCode: varchar("link_code", { length: 32 }),
    linkCodeExpiresAt: timestamp("link_code_expires_at", { fsp: 3 }),
    linkedAt: timestamp("linked_at", { fsp: 3 }),
  },
  (table) => [index("telegram_links_code_idx").on(table.linkCode)],
);

export const outgoingWebhooks = mysqlTable("outgoing_webhooks", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  url: varchar("url", { length: 500 }).notNull(),
  secret: varchar("secret", { length: 255 }).notNull(),
  events: json("events").$type<string[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});

export interface PluginConfigField {
  key: string;
  label: string;
  type: "text" | "password" | "number" | "boolean" | "url";
  placeholder?: string;
  required?: boolean;
  defaultValue?: string | number | boolean;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  category?: "payment" | "notification" | "automation" | "security" | "general";
  homepage?: string;
  webhookUrl?: string;
  configSchema?: PluginConfigField[];
  sourceFormat?: "arjunactyl" | "pelican" | "blueprint";
  ecosystem?: "Arjunactyl" | "Pelican" | "Pterodactyl Blueprint";
  runtimeCompatibility?: "native-webhook" | "metadata-bridge";
  pelican?: {
    namespace?: string;
    class?: string;
    panels?: string[];
    panelVersion?: string;
    originalCategory?: string;
  };
  blueprint?: {
    target?: string;
    flags?: string;
    adminView?: string;
    adminWrapper?: string;
    dashboardWrapper?: string;
    routers?: Record<string, string>;
    migrations?: string;
    console?: string;
  };
  detectedAssets?: {
    routes: string[];
    views: string[];
    components: string[];
    migrations: string[];
    scripts: string[];
  };
  bridge?: {
    adminSidebar?: boolean;
    userSidebar?: boolean;
    sidebarLabel?: string;
    adminEntry?: string;
    clientEntry?: string;
    endpoints?: Array<{ scope: string; path: string }>;
    bridgeMode?: "iframe-html" | "adaptive-view" | "webhook-console";
  };
}

export interface InstalledPluginFile {
  path: string;
  size: number;
  preview?: string;
}

export const installedPlugins = mysqlTable("installed_plugins", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  version: varchar("version", { length: 32 }).notNull(),
  description: text("description"),
  author: varchar("author", { length: 128 }),
  category: varchar("category", { length: 64 }).notNull().default("general"),
  manifest: json("manifest").$type<PluginManifest>().notNull(),
  config: json("config").$type<Record<string, string | number | boolean>>().notNull().default({}),
  files: json("files").$type<InstalledPluginFile[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  installedBy: varchar("installed_by", { length: 36 }),
  bridgeStatus: varchar("bridge_status", { length: 16 }).notNull().default("pending"),
  bridgeSecretEnc: text("bridge_secret_enc"),
  bridgeLastCheckAt: timestamp("bridge_last_check_at", { fsp: 3 }),
  bridgeLastError: text("bridge_last_error"),
  bridgeLatencyMs: int("bridge_latency_ms"),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { fsp: 3 }).defaultNow().onUpdateNow().notNull(),
});

export const supportTickets = mysqlTable("support_tickets", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  subject: varchar("subject", { length: 200 }).notNull(),
  category: varchar("category", { length: 48 }).notNull().default("general"),
  priority: varchar("priority", { length: 24 }).notNull().default("normal"),
  status: varchar("status", { length: 24 }).notNull().default("open"),
  escalated: boolean("escalated").notNull().default(false),
  aiReplies: int("ai_replies").notNull().default(0),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { fsp: 3 }).defaultNow().onUpdateNow().notNull(),
});

export const supportTicketMessages = mysqlTable("support_ticket_messages", {
  id: varchar("id", { length: 36 }).primaryKey(),
  ticketId: varchar("ticket_id", { length: 36 })
    .notNull()
    .references(() => supportTickets.id, { onDelete: "cascade" }),
  senderId: varchar("sender_id", { length: 36 }).notNull(),
  senderRole: varchar("sender_role", { length: 16 }).notNull().default("user"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});

export const userDomains = mysqlTable(
  "user_domains",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    serverId: varchar("server_id", { length: 36 }),
    subdomain: varchar("subdomain", { length: 100 }).notNull(),
    fullDomain: varchar("full_domain", { length: 255 }).notNull().unique(),
    recordType: varchar("record_type", { length: 16 }).notNull().default("A"),
    target: varchar("target", { length: 255 }).notNull(),
    port: int("port"),
    srvService: varchar("srv_service", { length: 64 }),
    proxied: boolean("proxied").notNull().default(false),
    cloudflareRecordId: varchar("cloudflare_record_id", { length: 128 }),
    createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
  },
  (table) => [index("user_domains_user_idx").on(table.userId)],
);

export const aiUsage = mysqlTable(
  "ai_usage",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 }).notNull(),
    day: varchar("day", { length: 10 }).notNull(),
    requests: int("requests").notNull().default(0),
    promptTokens: int("prompt_tokens").notNull().default(0),
    completionTokens: int("completion_tokens").notNull().default(0),
    cacheHits: int("cache_hits").notNull().default(0),
  },
  (table) => [unique("ai_usage_user_day_unique").on(table.userId, table.day)],
);

export const aiResponseCache = mysqlTable("ai_response_cache", {
  id: varchar("id", { length: 64 }).primaryKey(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  hits: int("hits").notNull().default(0),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});

export const announcements = mysqlTable("announcements", {
  id: varchar("id", { length: 36 }).primaryKey(),
  title: varchar("title", { length: 160 }).notNull(),
  message: text("message").notNull(),
  tone: varchar("tone", { length: 24 }).notNull().default("info"), // info | warning | success | danger
  isActive: boolean("is_active").notNull().default(true),
  createdBy: varchar("created_by", { length: 36 }),
  createdAt: timestamp("created_at", { fsp: 3 }).defaultNow().notNull(),
});
