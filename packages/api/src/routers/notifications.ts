import { randomInt, randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { db } from "@struxa/db";
import {
  notificationChannels,
  notificationPreferences,
  settings,
  user,
} from "@struxa/db";
import { decrypt, encrypt } from "../lib/crypto";
import {
  NOTIFICATION_EVENT_CATALOG,
  getRecentNotificationLogs,
  hashOtp,
  normalizeIndoPhone,
  sendWhatsAppBusinessMessage,
} from "../services/notification-dispatcher";
import { recordActivity } from "../services/activity";
import { adminProcedure, protectedProcedure } from "../index";
import {
  SENTINEL,
  buildDiscordComponents,
  buildMessage,
  getAdminNotificationConfig,
  getUserNotificationConfig,
  isValidDiscordWebhookUrl,
  isValidTelegramBotToken,
  isValidTelegramChatId,
  postDiscord,
  postTelegram,
} from "../services/notifications";

async function upsertSetting(key: string, value: string) {
  await db
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}

function resolveSecret(
  input: string | undefined,
  validate: (v: string) => void,
): "keep" | "clear" | string {
  if (input === undefined || input === SENTINEL) return "keep";
  if (input === "") return "clear";
  validate(input);
  return input;
}

export const notificationsRouter = {
  getAdminConfig: adminProcedure.handler(async () => {
    const rows = await db.select().from(settings);
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
    return {
      discordEnabled: s.notifications_discord_enabled === "true",
      discordWebhookSet: !!s.notifications_discord_webhook_url,
      telegramEnabled: s.notifications_telegram_enabled === "true",
      telegramTokenSet: !!s.notifications_telegram_bot_token,
      telegramChatId: s.notifications_telegram_chat_id ?? "",
      userConfigEnabled: s.notifications_user_config_enabled === "true",
    };
  }),

  saveAdminConfig: adminProcedure
    .input(
      z.object({
        discordEnabled: z.boolean().optional(),
        discordWebhookUrl: z.string().max(500).optional(),
        telegramEnabled: z.boolean().optional(),
        telegramBotToken: z.string().max(300).optional(),
        telegramChatId: z.string().max(64).optional(),
        userConfigEnabled: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const pairs: Array<{ key: string; value: string }> = [];
      if (input.discordEnabled !== undefined) pairs.push({ key: "notifications_discord_enabled", value: String(input.discordEnabled) });
      if (input.telegramEnabled !== undefined) pairs.push({ key: "notifications_telegram_enabled", value: String(input.telegramEnabled) });
      if (input.userConfigEnabled !== undefined) pairs.push({ key: "notifications_user_config_enabled", value: String(input.userConfigEnabled) });

      const discordWebhook = resolveSecret(input.discordWebhookUrl, (v) => {
        if (!isValidDiscordWebhookUrl(v)) throw new ORPCError("BAD_REQUEST", { message: "Invalid Discord webhook URL" });
      });
      if (discordWebhook === "clear") {
        await db.delete(settings).where(eq(settings.key, "notifications_discord_webhook_url"));
      } else if (discordWebhook !== "keep") {
        pairs.push({ key: "notifications_discord_webhook_url", value: encrypt(discordWebhook) });
      }

      const telegramToken = resolveSecret(input.telegramBotToken, (v) => {
        if (!isValidTelegramBotToken(v)) throw new ORPCError("BAD_REQUEST", { message: "Invalid Telegram bot token" });
      });
      if (telegramToken === "clear") {
        await db.delete(settings).where(eq(settings.key, "notifications_telegram_bot_token"));
      } else if (telegramToken !== "keep") {
        pairs.push({ key: "notifications_telegram_bot_token", value: encrypt(telegramToken) });
      }

      const telegramChatId = resolveSecret(input.telegramChatId, (v) => {
        if (!isValidTelegramChatId(v)) throw new ORPCError("BAD_REQUEST", { message: "Invalid Telegram chat id" });
      });
      if (telegramChatId === "clear") {
        await db.delete(settings).where(eq(settings.key, "notifications_telegram_chat_id"));
      } else if (telegramChatId !== "keep") {
        pairs.push({ key: "notifications_telegram_chat_id", value: telegramChatId });
      }

      for (const { key, value } of pairs) {
        await upsertSetting(key, value);
      }
      context.revalidate?.();
      recordActivity({ eventType: "admin:settings.update", userId: context.session.user.id, ip: context.ip, properties: { keys: pairs.map((p) => p.key) } });
    }),

  test: adminProcedure
    .input(z.object({ channel: z.enum(["discord", "telegram"]) }))
    .handler(async ({ input }) => {
      const cfg = await getAdminNotificationConfig();
      const message = buildMessage("test", { appName: cfg.appName });
      try {
        if (input.channel === "discord") {
          if (!cfg.discordEnabled || !cfg.discordWebhookUrl) {
            return { ok: false as const, error: "Discord is not configured or disabled" };
          }
          await postDiscord(cfg.discordWebhookUrl, buildDiscordComponents("test", { appName: cfg.appName }));
        } else {
          if (!cfg.telegramEnabled || !cfg.telegramToken || !cfg.telegramChatId) {
            return { ok: false as const, error: "Telegram is not configured or disabled" };
          }
          await postTelegram(cfg.telegramToken, cfg.telegramChatId, message);
        }
        return { ok: true as const };
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : "Send failed" };
      }
    }),

  getUserConfig: protectedProcedure.handler(async ({ context }) => {
    const row = await db.query.settings.findFirst({
      where: eq(settings.key, "notifications_user_config_enabled"),
    });
    if (row?.value !== "true") return { enabled: false as const };
    const me = await db.query.user.findFirst({
      where: eq(user.id, context.session.user.id),
    });
    return {
      enabled: true as const,
      discordWebhookSet: !!me?.notificationDiscordWebhook,
      telegramTokenSet: !!me?.notificationTelegramToken,
      telegramChatId: me?.notificationTelegramChatId ?? "",
    };
  }),

  saveUserConfig: protectedProcedure
    .input(
      z.object({
        discordWebhookUrl: z.string().max(500).optional(),
        telegramBotToken: z.string().max(300).optional(),
        telegramChatId: z.string().max(64).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const row = await db.query.settings.findFirst({
        where: eq(settings.key, "notifications_user_config_enabled"),
      });
      if (row?.value !== "true") {
        throw new ORPCError("FORBIDDEN", { message: "User notifications are disabled" });
      }

      const updates: Record<string, string | null> = {};
      const discordWebhook = resolveSecret(input.discordWebhookUrl, (v) => {
        if (!isValidDiscordWebhookUrl(v)) throw new ORPCError("BAD_REQUEST", { message: "Invalid Discord webhook URL" });
      });
      if (discordWebhook === "clear") updates.notificationDiscordWebhook = null;
      else if (discordWebhook !== "keep") updates.notificationDiscordWebhook = encrypt(discordWebhook);

      const telegramToken = resolveSecret(input.telegramBotToken, (v) => {
        if (!isValidTelegramBotToken(v)) throw new ORPCError("BAD_REQUEST", { message: "Invalid Telegram bot token" });
      });
      if (telegramToken === "clear") updates.notificationTelegramToken = null;
      else if (telegramToken !== "keep") updates.notificationTelegramToken = encrypt(telegramToken);

      const telegramChatId = resolveSecret(input.telegramChatId, (v) => {
        if (!isValidTelegramChatId(v)) throw new ORPCError("BAD_REQUEST", { message: "Invalid Telegram chat id" });
      });
      if (telegramChatId === "clear") updates.notificationTelegramChatId = null;
      else if (telegramChatId !== "keep") updates.notificationTelegramChatId = telegramChatId;

      if (Object.keys(updates).length > 0) {
        await db.update(user).set(updates).where(eq(user.id, context.session.user.id));
      }
    }),

  testUser: protectedProcedure
    .input(z.object({ channel: z.enum(["discord", "telegram"]) }))
    .handler(async ({ context, input }) => {
      const cfg = await getUserNotificationConfig(context.session.user.id);
      if (!cfg) return { ok: false as const, error: "User notifications are disabled" };
      const message = buildMessage("test", { appName: cfg.appName });
      try {
        if (input.channel === "discord") {
          if (!cfg.discordWebhookUrl) {
            return { ok: false as const, error: "Discord webhook is not configured" };
          }
          await postDiscord(cfg.discordWebhookUrl, buildDiscordComponents("test", { appName: cfg.appName }));
        } else {
          if (!cfg.telegramToken || !cfg.telegramChatId) {
            return { ok: false as const, error: "Telegram is not configured" };
          }
          await postTelegram(cfg.telegramToken, cfg.telegramChatId, message);
        }
        return { ok: true as const };
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : "Send failed" };
      }
    }),

  getWhatsAppBusinessConfig: adminProcedure.handler(async () => {
    const rows = await db.select().from(settings);
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
    return {
      enabled: s.whatsapp_business_enabled === "true",
      phoneNumberId: s.whatsapp_phone_number_id ?? "",
      accessTokenSet: !!s.whatsapp_access_token,
    };
  }),

  saveWhatsAppBusinessConfig: adminProcedure
    .input(
      z.object({
        enabled: z.boolean(),
        phoneNumberId: z.string().max(64).optional(),
        accessToken: z.string().max(500).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      await upsertSetting("whatsapp_business_enabled", String(input.enabled));
      if (input.phoneNumberId !== undefined) {
        await upsertSetting("whatsapp_phone_number_id", input.phoneNumberId.trim());
      }
      if (input.accessToken && input.accessToken !== SENTINEL) {
        await upsertSetting("whatsapp_access_token", encrypt(input.accessToken.trim()));
      }
      recordActivity({
        eventType: "admin:notifications.whatsapp_config",
        userId: context.session.user.id,
        ip: context.ip,
      });
    }),

  getUserChannelPreferences: protectedProcedure.handler(async ({ context }) => {
    const userId = context.session.user.id;
    const [channels, prefs] = await Promise.all([
      db.query.notificationChannels.findMany({
        where: eq(notificationChannels.userId, userId),
      }),
      db.query.notificationPreferences.findMany({
        where: eq(notificationPreferences.userId, userId),
      }),
    ]);

    const wa = channels.find((c) => c.channel === "whatsapp");
    const prefMap = new Map(prefs.map((p) => [p.eventType, p]));

    return {
      whatsapp: wa
        ? {
            phone: wa.target,
            verified: wa.verified,
            optedOut: wa.optedOut,
          }
        : null,
      events: NOTIFICATION_EVENT_CATALOG.map((ev) => {
        const saved = prefMap.get(ev.key);
        return {
          eventType: ev.key,
          label: ev.label,
          critical: ev.critical,
          emailEnabled: saved ? saved.emailEnabled : true,
          telegramEnabled: saved ? saved.telegramEnabled : true,
          whatsappEnabled: saved ? saved.whatsappEnabled : true,
          quietHoursStart: saved?.quietHoursStart ?? "22:00",
          quietHoursEnd: saved?.quietHoursEnd ?? "06:00",
        };
      }),
    };
  }),

  updateUserChannelPreference: protectedProcedure
    .input(
      z.object({
        eventType: z.string().min(1).max(64),
        emailEnabled: z.boolean(),
        telegramEnabled: z.boolean(),
        whatsappEnabled: z.boolean(),
        quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).default("22:00"),
        quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).default("06:00"),
      }),
    )
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const existing = await db.query.notificationPreferences.findFirst({
        where: and(
          eq(notificationPreferences.userId, userId),
          eq(notificationPreferences.eventType, input.eventType),
        ),
      });
      if (existing) {
        await db
          .update(notificationPreferences)
          .set({
            emailEnabled: input.emailEnabled,
            telegramEnabled: input.telegramEnabled,
            whatsappEnabled: input.whatsappEnabled,
            quietHoursStart: input.quietHoursStart,
            quietHoursEnd: input.quietHoursEnd,
          })
          .where(eq(notificationPreferences.id, existing.id));
      } else {
        await db.insert(notificationPreferences).values({
          id: randomUUID(),
          userId,
          eventType: input.eventType,
          emailEnabled: input.emailEnabled,
          telegramEnabled: input.telegramEnabled,
          whatsappEnabled: input.whatsappEnabled,
          quietHoursStart: input.quietHoursStart,
          quietHoursEnd: input.quietHoursEnd,
        });
      }
    }),

  requestWhatsAppOtp: protectedProcedure
    .input(z.object({ phone: z.string().min(8).max(24) }))
    .handler(async ({ context, input }) => {
      const normalized = normalizeIndoPhone(input.phone);
      if (normalized.length < 10 || normalized.length > 16) {
        throw new ORPCError("BAD_REQUEST", { message: "Nomor WhatsApp tidak valid." });
      }

      const code = String(randomInt(100000, 999999));
      const otpHash = hashOtp(code);
      const expiresAt = new Date(Date.now() + 10 * 60_000);
      const userId = context.session.user.id;

      const existing = await db.query.notificationChannels.findFirst({
        where: and(
          eq(notificationChannels.userId, userId),
          eq(notificationChannels.channel, "whatsapp"),
        ),
      });

      if (existing) {
        await db
          .update(notificationChannels)
          .set({
            target: normalized,
            verified: false,
            optedOut: false,
            otpCodeHash: otpHash,
            otpExpiresAt: expiresAt,
          })
          .where(eq(notificationChannels.id, existing.id));
      } else {
        await db.insert(notificationChannels).values({
          id: randomUUID(),
          userId,
          channel: "whatsapp",
          target: normalized,
          verified: false,
          optedOut: false,
          otpCodeHash: otpHash,
          otpExpiresAt: expiresAt,
        });
      }

      const rows = await db.select().from(settings);
      const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
      if (
        s.whatsapp_business_enabled === "true" &&
        s.whatsapp_phone_number_id &&
        s.whatsapp_access_token
      ) {
        const token = decrypt(s.whatsapp_access_token);
        const res = await sendWhatsAppBusinessMessage(
          s.whatsapp_phone_number_id,
          token,
          normalized,
          `Kode verifikasi arjunactyl kamu: ${code}. Berlaku 10 menit. Jangan bagikan kode ini kepada siapa pun.`,
        );
        return { sent: res.ok, phone: normalized, error: res.error };
      }

      return {
        sent: false,
        phone: normalized,
        error: "WhatsApp Business API belum dikonfigurasi operator.",
      };
    }),

  verifyWhatsAppOtp: protectedProcedure
    .input(z.object({ code: z.string().length(6) }))
    .handler(async ({ context, input }) => {
      const ch = await db.query.notificationChannels.findFirst({
        where: and(
          eq(notificationChannels.userId, context.session.user.id),
          eq(notificationChannels.channel, "whatsapp"),
        ),
      });
      if (!ch || !ch.otpCodeHash || !ch.otpExpiresAt) {
        throw new ORPCError("BAD_REQUEST", { message: "Belum ada permintaan kode OTP." });
      }
      if (ch.otpExpiresAt.getTime() < Date.now()) {
        throw new ORPCError("BAD_REQUEST", { message: "Kode OTP sudah kedaluwarsa." });
      }
      if (hashOtp(input.code) !== ch.otpCodeHash) {
        throw new ORPCError("BAD_REQUEST", { message: "Kode OTP tidak cocok." });
      }

      await db
        .update(notificationChannels)
        .set({ verified: true, optedOut: false, otpCodeHash: null, otpExpiresAt: null })
        .where(eq(notificationChannels.id, ch.id));

      return { verified: true, phone: ch.target };
    }),

  optOutWhatsApp: protectedProcedure
    .input(z.object({ optedOut: z.boolean() }))
    .handler(async ({ context, input }) => {
      await db
        .update(notificationChannels)
        .set({ optedOut: input.optedOut })
        .where(
          and(
            eq(notificationChannels.userId, context.session.user.id),
            eq(notificationChannels.channel, "whatsapp"),
          ),
        );
    }),

  listMyLogs: protectedProcedure.handler(async ({ context }) => {
    return getRecentNotificationLogs(context.session.user.id);
  }),

  adminListLogs: adminProcedure.handler(async () => {
    return getRecentNotificationLogs();
  }),
};
