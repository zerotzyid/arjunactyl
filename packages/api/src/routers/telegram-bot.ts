import { randomBytes, randomUUID } from "crypto";
import { eq, desc } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { db, settings, telegramLinks, user } from "@struxa/db";
import { encrypt, safeDecrypt } from "../lib/crypto";
import { sendTelegramDirectMessage } from "../services/notification-dispatcher";
import { syncPendingTelegramUpdates } from "../services/telegram-poller";
import { adminProcedure, protectedProcedure } from "../index";

async function getTelegramSettingsMap(): Promise<Record<string, string>> {
  const rows = await db.select().from(settings);
  return Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
}

async function upsertSetting(key: string, value: string): Promise<void> {
  const existing = await db.query.settings.findFirst({
    where: eq(settings.key, key),
  });
  if (existing) {
    await db.update(settings).set({ value }).where(eq(settings.key, key));
  } else {
    await db.insert(settings).values({ key, value });
  }
}

export async function sendAdminTelegramAlert(
  eventType: "payment" | "node_offline" | "abuse",
  message: string,
): Promise<void> {
  try {
    const s = await getTelegramSettingsMap();
    if (s.notifications_telegram_enabled !== "true") return;
    const token = s.notifications_telegram_bot_token
      ? safeDecrypt(s.notifications_telegram_bot_token)
      : "";
    const chatId = s.notifications_telegram_chat_id?.trim() ?? "";
    if (!token || !chatId) return;

    if (eventType === "payment" && s.telegram_alert_payment === "false") return;
    if (eventType === "node_offline" && s.telegram_alert_node === "false") return;
    if (eventType === "abuse" && s.telegram_alert_abuse === "false") return;

    await sendTelegramDirectMessage(token, chatId, message);
  } catch (err) {
    console.error("[telegram-bot] sendAdminTelegramAlert failed:", err);
  }
}

export const telegramBotRouter = {
  getLinkStatus: protectedProcedure.handler(async ({ context }) => {
    const link = await db.query.telegramLinks.findFirst({
      where: eq(telegramLinks.userId, context.session.user.id),
    });
    if (!link) {
      return { linked: false, telegramUsername: null, pendingCode: null };
    }
    const codeValid =
      link.linkCode &&
      link.linkCodeExpiresAt &&
      link.linkCodeExpiresAt.getTime() > Date.now();
    return {
      linked: Boolean(link.telegramChatId),
      telegramUsername: link.telegramUsername,
      linkedAt: link.linkedAt,
      pendingCode: codeValid ? link.linkCode : null,
    };
  }),

  generateLinkCode: protectedProcedure.handler(async ({ context }) => {
    const code = `ARJ-${randomBytes(3).toString("hex").toUpperCase()}`;
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    const existing = await db.query.telegramLinks.findFirst({
      where: eq(telegramLinks.userId, context.session.user.id),
    });

    if (existing) {
      await db
        .update(telegramLinks)
        .set({ linkCode: code, linkCodeExpiresAt: expiresAt })
        .where(eq(telegramLinks.id, existing.id));
    } else {
      await db.insert(telegramLinks).values({
        id: randomUUID(),
        userId: context.session.user.id,
        linkCode: code,
        linkCodeExpiresAt: expiresAt,
      });
    }

    return { code, expiresAt: expiresAt.toISOString() };
  }),

  unlinkTelegram: protectedProcedure.handler(async ({ context }) => {
    await db.delete(telegramLinks).where(eq(telegramLinks.userId, context.session.user.id));
  }),

  adminGetConfig: adminProcedure.handler(async () => {
    const s = await getTelegramSettingsMap();
    const linkedUsers = await db
      .select({
        id: telegramLinks.id,
        userId: telegramLinks.userId,
        userName: user.name,
        userEmail: user.email,
        telegramChatId: telegramLinks.telegramChatId,
        telegramUsername: telegramLinks.telegramUsername,
        linkedAt: telegramLinks.linkedAt,
      })
      .from(telegramLinks)
      .leftJoin(user, eq(telegramLinks.userId, user.id))
      .orderBy(desc(telegramLinks.linkedAt));

    return {
      enabled: s.notifications_telegram_enabled === "true",
      tokenSet: Boolean(s.notifications_telegram_bot_token),
      botUsername: s.telegram_bot_username ?? "",
      webhookSecretSet: Boolean(s.telegram_bot_webhook_secret),
      adminChatId: s.notifications_telegram_chat_id ?? "",
      alertPayment: s.telegram_alert_payment !== "false",
      alertNodeOffline: s.telegram_alert_node !== "false",
      alertAbuse: s.telegram_alert_abuse !== "false",
      linkedUsers: linkedUsers.filter((u) => Boolean(u.telegramChatId)),
    };
  }),

  adminSaveConfig: adminProcedure
    .input(
      z.object({
        enabled: z.boolean(),
        botToken: z.string().max(300).optional(),
        botUsername: z.string().max(128).optional(),
        webhookSecret: z.string().max(256).optional(),
        adminChatId: z.string().max(64).optional(),
        alertPayment: z.boolean().optional(),
        alertNodeOffline: z.boolean().optional(),
        alertAbuse: z.boolean().optional(),
      }),
    )
    .handler(async ({ input }) => {
      await upsertSetting("notifications_telegram_enabled", String(input.enabled));
      if (input.botToken && input.botToken.trim()) {
        await upsertSetting(
          "notifications_telegram_bot_token",
          encrypt(input.botToken.trim()),
        );
      }
      if (input.botUsername !== undefined) {
        await upsertSetting(
          "telegram_bot_username",
          input.botUsername.trim().replace(/^@/, ""),
        );
      }
      if (input.webhookSecret && input.webhookSecret.trim()) {
        await upsertSetting(
          "telegram_bot_webhook_secret",
          encrypt(input.webhookSecret.trim()),
        );
      }
      if (input.adminChatId !== undefined) {
        await upsertSetting("notifications_telegram_chat_id", input.adminChatId.trim());
      }
      if (input.alertPayment !== undefined) {
        await upsertSetting("telegram_alert_payment", String(input.alertPayment));
      }
      if (input.alertNodeOffline !== undefined) {
        await upsertSetting("telegram_alert_node", String(input.alertNodeOffline));
      }
      if (input.alertAbuse !== undefined) {
        await upsertSetting("telegram_alert_abuse", String(input.alertAbuse));
      }
      return { ok: true };
    }),

  adminGetWebhookInfo: adminProcedure.handler(async () => {
    const s = await getTelegramSettingsMap();
    const token = s.notifications_telegram_bot_token
      ? safeDecrypt(s.notifications_telegram_bot_token)
      : "";
    if (!token) {
      return { configured: false as const };
    }

    const [meRes, whRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${token}/getMe`, {
        signal: AbortSignal.timeout(8000),
      }),
      fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, {
        signal: AbortSignal.timeout(8000),
      }),
    ]);

    const meData = (await meRes.json()) as {
      ok: boolean;
      description?: string;
      result?: { id: number; username?: string; first_name?: string };
    };
    const whData = (await whRes.json()) as {
      ok: boolean;
      result?: {
        url?: string;
        pending_update_count?: number;
        last_error_message?: string;
      };
    };

    if (!meData.ok) {
      return {
        configured: true as const,
        valid: false as const,
        error: meData.description ?? "Token bot tidak valid",
      };
    }

    if (meData.result?.username && !s.telegram_bot_username) {
      await upsertSetting("telegram_bot_username", meData.result.username);
    }

    return {
      configured: true as const,
      valid: true as const,
      bot: {
        id: meData.result?.id,
        username: meData.result?.username ?? "",
        firstName: meData.result?.first_name ?? "",
      },
      webhook: {
        url: whData.result?.url ?? "",
        pendingUpdateCount: whData.result?.pending_update_count ?? 0,
        lastErrorMessage: whData.result?.last_error_message ?? null,
      },
    };
  }),

  adminSetWebhook: adminProcedure
    .input(z.object({ webhookUrl: z.string().url() }))
    .handler(async ({ input }) => {
      const s = await getTelegramSettingsMap();
      const token = s.notifications_telegram_bot_token
        ? safeDecrypt(s.notifications_telegram_bot_token)
        : "";
      if (!token) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Bot Token belum disimpan.",
        });
      }

      const secret = s.telegram_bot_webhook_secret
        ? safeDecrypt(s.telegram_bot_webhook_secret)
        : "";

      const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: input.webhookUrl,
          ...(secret ? { secret_token: secret } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = (await res.json()) as { ok: boolean; description?: string };
      if (!data.ok) {
        throw new ORPCError("BAD_REQUEST", {
          message: data.description ?? "Gagal memasang webhook Telegram",
        });
      }
      return { ok: true, description: data.description ?? "Webhook terpasang" };
    }),

  adminDeleteWebhook: adminProcedure.handler(async () => {
    const s = await getTelegramSettingsMap();
    const token = s.notifications_telegram_bot_token
      ? safeDecrypt(s.notifications_telegram_bot_token)
      : "";
    if (!token) {
      throw new ORPCError("BAD_REQUEST", { message: "Bot Token belum disimpan." });
    }
    const res = await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`, {
      method: "POST",
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (!data.ok) {
      throw new ORPCError("BAD_REQUEST", {
        message: data.description ?? "Gagal menghapus webhook",
      });
    }
    return { ok: true };
  }),

  adminSendTestMessage: adminProcedure
    .input(
      z.object({
        chatId: z.string().min(1).max(64),
        message: z.string().max(1000).optional(),
      }),
    )
    .handler(async ({ input }) => {
      const s = await getTelegramSettingsMap();
      const token = s.notifications_telegram_bot_token
        ? safeDecrypt(s.notifications_telegram_bot_token)
        : "";
      if (!token) {
        throw new ORPCError("BAD_REQUEST", { message: "Bot Token belum disimpan." });
      }
      await sendTelegramDirectMessage(
        token,
        input.chatId.trim(),
        input.message?.trim() || "Tes pesan berhasil dari Bot Resmi Arjunactyl!",
      );
      return { ok: true };
    }),

  adminUnlinkUser: adminProcedure
    .input(z.object({ linkId: z.string() }))
    .handler(async ({ input }) => {
      await db.delete(telegramLinks).where(eq(telegramLinks.id, input.linkId));
      return { ok: true };
    }),

  adminSyncUpdates: adminProcedure.handler(async () => {
    return syncPendingTelegramUpdates();
  }),
};
